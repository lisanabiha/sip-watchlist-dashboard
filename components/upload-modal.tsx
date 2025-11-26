"use client"

import type React from "react"
import { useState, useEffect } from "react"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Upload, Loader2, CheckCircle2 } from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import { Progress } from "@/components/ui/progress"
import { collection, writeBatch, doc } from "firebase/firestore"
import { db } from "@/lib/firebaseClient"

declare global {
    interface Window {
        pdfjsLib: any;
    }
}

interface UploadModalProps {
    open: boolean
    onClose: () => void
    onSuccess?: () => void
}

export function UploadModal({ open, onClose, onSuccess }: UploadModalProps) {
    const [file, setFile] = useState<File | null>(null)
    const [uploading, setUploading] = useState(false)
    const [progress, setProgress] = useState(0)
    const [uploadComplete, setUploadComplete] = useState(false)
    const [stats, setStats] = useState({ total: 0, success: 0, failed: 0 })
    const { toast } = useToast()
    const [isEngineReady, setIsEngineReady] = useState(false)

    useEffect(() => {
        if (window.pdfjsLib) {
            setIsEngineReady(true)
            return
        }
        const script = document.createElement("script")
        script.src = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js"
        script.onload = () => {
            window.pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js"
            setIsEngineReady(true)
        }
        document.body.appendChild(script)
    }, [])

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            setFile(e.target.files[0])
            setUploadComplete(false)
            setStats({ total: 0, success: 0, failed: 0 })
        }
    }

    /**
     * SMART ROW PARSER 🧠
     * Tries to intelligently split a raw line into: Name | ID | Ref | Risk
     */
    const parseRawLine = (line: string) => {
        // 1. Remove Row Number (e.g. "15 ", "3 ")
        let clean = line.replace(/^\d+\s+/, "").trim();

        // 2. Extract Status (Yes/No) from the end
        // Regex looks for "Yes Yes", "No Yes", "Yes No" at the very end
        const statusMatch = clean.match(/(Yes|No)\s+(Yes|No)$/i);
        let blacklisted = false;
        let highRisk = false;

        if (statusMatch) {
            const first = statusMatch[1].toLowerCase(); // Usually Blacklist col
            const second = statusMatch[2].toLowerCase(); // Usually Risk col
            blacklisted = first === "yes";
            highRisk = second === "yes";

            // Remove the status part from the string
            clean = clean.substring(0, statusMatch.index).trim();
        }

        // 3. Find ID Anchor
        // Priority 1: Malaysian IC (XXXXXX-XX-XXXX)
        let idMatch = clean.match(/(\d{6}-\d{2}-\d{4})/);

        // Priority 2: Generic ID (Letter + 6 digits) if IC not found
        if (!idMatch) {
            idMatch = clean.match(/([A-Z]\d{6,})/);
        }

        let name = clean;
        let id = "";
        let reference = "";

        if (idMatch) {
            id = idMatch[0];
            const splitIndex = clean.indexOf(id);

            // Everything BEFORE the ID is the Name
            name = clean.substring(0, splitIndex).trim();

            // Everything AFTER the ID is the Reference
            reference = clean.substring(splitIndex + id.length).trim();
        } else {
            // Fallback: If no ID pattern found, check if there's a reference number
            // Assume the name ends where the first digit appears
            const firstDigit = clean.search(/\d/);
            if (firstDigit > 3) { // Ensure name is at least 3 chars
                name = clean.substring(0, firstDigit).trim();
                const remainder = clean.substring(firstDigit).trim();
                // Split remainder by space: First part ID, rest Reference
                const parts = remainder.split(" ");
                id = parts[0] || "";
                reference = parts.slice(1).join(" ");
            }
        }

        return { name, id, reference, highRisk, blacklisted };
    };

    const handleUpload = async () => {
        if (!file || !isEngineReady) return
        setUploading(true)
        setProgress(0)

        try {
            const arrayBuffer = await file.arrayBuffer()
            const pdf = await window.pdfjsLib.getDocument({ data: arrayBuffer }).promise
            const parsedRows: any[] = []

            for (let i = 1; i <= pdf.numPages; i++) {
                const page = await pdf.getPage(i)
                const textContent = await page.getTextContent()

                // --- TABLE RECONSTRUCTION (Y-Axis Grouping) ---
                const items = textContent.items.map((item: any) => ({
                    str: item.str,
                    y: Math.round(item.transform[5]), // Rounding handles slight misalignments
                    x: item.transform[4]
                }))

                const rowMap = new Map<number, any[]>()
                const tolerance = 8 // Pixel tolerance for "same line"

                items.forEach((item: any) => {
                    let matchY = null
                    for (const yKey of rowMap.keys()) {
                        if (Math.abs(yKey - item.y) < tolerance) {
                            matchY = yKey; break;
                        }
                    }
                    if (matchY !== null) rowMap.get(matchY)?.push(item)
                    else rowMap.set(item.y, [item])
                })

                // Join items into lines
                const rawLines = Array.from(rowMap.entries())
                    .sort((a, b) => b[0] - a[0]) // Top to bottom
                    .map(([_, rowItems]) => {
                        rowItems.sort((a: any, b: any) => a.x - b.x) // Left to right
                        return rowItems.map((i: any) => i.str).join(" ").trim()
                    })

                // --- FILTERING (Kill Headers & Noise) ---
                const validLines = rawLines.filter(line => {
                    if (line.length < 5) return false // Too short
                    const upper = line.toUpperCase()

                    // Kill Header Rows explicitly
                    if (upper.includes("NRIC/OLD") && upper.includes("NAME")) return false
                    if (upper.includes("BLACKLIST") && upper.includes("HIGH RISK")) return false
                    if (upper.startsWith("NO NAME")) return false

                    // Kill Page Numbers
                    if (/Page \d+ of \d+/i.test(line)) return false

                    return true
                })

                // --- PARSE & ADD TO BATCH ---
                validLines.forEach(line => {
                    parsedRows.push(parseRawLine(line));
                })
            }

            if (parsedRows.length === 0) throw new Error("No valid data rows found.")

            // SAVE TO FIREBASE
            const batch = writeBatch(db)
            const colRef = collection(db, "negative_listings")

            parsedRows.forEach((row, i) => {
                const docRef = doc(colRef)
                batch.set(docRef, {
                    name: row.name,         // Just the name
                    entityName: row.name,   // Just the name
                    identificationNumber: row.id,
                    reference: row.reference,
                    highRisk: row.highRisk,
                    blacklisted: row.blacklisted,
                    dateAdded: new Date().toISOString(),
                    source: file.name,
                    entityType: "Individual", // Default
                    country: "Unknown"
                })
                setProgress(((i + 1) / parsedRows.length) * 100)
            })

            await batch.commit()

            setStats({ total: parsedRows.length, success: parsedRows.length, failed: 0 })
            setUploadComplete(true)
            if (onSuccess) onSuccess()

            setTimeout(() => { setUploading(false); onClose() }, 1500)

        } catch (err: any) {
            console.error("Parse Error:", err)
            toast({ title: "Error", description: err.message, variant: "destructive" })
            setUploading(false)
        }
    }

    return (
        <Dialog open={open} onOpenChange={onClose}>
            <DialogContent className="max-w-lg bg-card/95 backdrop-blur-xl border border-border/40 shadow-2xl rounded-2xl">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <Upload className="h-5 w-5 text-primary" /> Upload PDF Watchlist
                    </DialogTitle>
                </DialogHeader>

                {!uploadComplete ? (
                    <div className="flex flex-col items-center justify-center border-2 border-dashed border-border/40 rounded-xl py-10 px-6 mt-4 bg-muted/20">
                        <input type="file" accept=".pdf" onChange={handleFileChange} className="hidden" id="upload-file" disabled={uploading} />
                        <label htmlFor="upload-file" className="cursor-pointer flex flex-col items-center gap-3">
                            <div className="h-16 w-16 rounded-2xl bg-primary/10 flex items-center justify-center">
                                <Upload className="h-8 w-8 text-primary" />
                            </div>
                            <span className="text-sm font-medium">Click to select PDF file</span>
                        </label>
                        {file && <p className="mt-4 text-sm font-semibold">{file.name}</p>}
                        {!isEngineReady && <p className="text-xs text-amber-500 mt-2 animate-pulse">Initializing Engine...</p>}
                    </div>
                ) : (
                    <div className="text-center py-6 space-y-2">
                        <CheckCircle2 className="h-12 w-12 text-green-500 mx-auto" />
                        <h3 className="text-lg font-bold">Upload Complete!</h3>
                        <p className="text-muted-foreground">Successfully added {stats.success} entities.</p>
                    </div>
                )}

                <div className="flex justify-end mt-4 gap-2">
                    <Button variant="ghost" onClick={onClose} disabled={uploading}>Cancel</Button>
                    <Button onClick={handleUpload} disabled={!file || uploading || !isEngineReady}>
                        {uploading ? <Loader2 className="animate-spin mr-2" /> : null}
                        {uploading ? "Processing..." : "Upload"}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    )
}
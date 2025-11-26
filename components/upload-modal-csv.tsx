"use client"

import type React from "react"

import { useState } from "react"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Upload } from "lucide-react"
import Papa from "papaparse"
import { collection, writeBatch, doc } from "firebase/firestore"
import { db } from "@/lib/firebaseClient"
import { useToast } from "@/hooks/use-toast"

interface UploadModalProps {
  open: boolean
  onClose: () => void
  onSuccess?: () => void
}

/**
 * CSV Upload Modal Component
 * Allows users to upload CSV files containing watchlist entities
 * Parses CSV and saves to Firestore
 */
export function UploadModal({ open, onClose, onSuccess }: UploadModalProps) {
  const [file, setFile] = useState<File | null>(null)
  const [uploading, setUploading] = useState(false)
  const { toast } = useToast()

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0])
    }
  }

  /**
   * Handles CSV upload and processing
   * Parses CSV, validates data, and saves to Firestore
   */
  const handleUpload = async () => {
    if (!file) return
    setUploading(true)

    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        const data = results.data as any[]
        const cleanedData: any[] = []

        data.forEach((row, i) => {
          if (Object.keys(row).length === 1) {
            const parts = Object.keys(row)[0].split(",")
            cleanedData.push({
              name: parts[0]?.trim(),
              id_info: parts[1]?.trim(),
              reference: parts[2]?.trim(),
              high_risk: parts[3]?.trim(),
              blacklist: parts[4]?.trim(),
            })
          } else {
            cleanedData.push(row)
          }
        })

        try {
          const batch = writeBatch(db)
          const colRef = collection(db, "negative_listings")

          cleanedData.forEach((row, i) => {
            if (!row.name || row.name.toLowerCase() === "name") {
              return
            }

            batch.set(doc(colRef), {
              name: String(row.name),
              id_info: String(row.id_info || ""),
              reference: String(row.reference || ""),
              high_risk: String(row.high_risk || "No"),
              blacklist: String(row.blacklist || "No"),
              dateAdded: new Date().toISOString(),
              source: "CSV Upload",
            })
          })

          await batch.commit()

          toast({
            title: "Upload Successful 🎉",
            description: `${cleanedData.length} entries added to Firestore. Refreshing dashboard...`,
          })

          if (onSuccess) {
            onSuccess()
          }

          setTimeout(() => {
            setUploading(false)
            onClose()
          }, 500)
        } catch (err) {
          toast({
            title: "Upload Failed",
            description: "Batch commit failed. Please try again.",
            variant: "destructive",
          })
          setUploading(false)
        }
      },
      error: (error) => {
        toast({
          title: "Parse Error",
          description: "Unable to parse CSV file. Please check formatting.",
          variant: "destructive",
        })
        setUploading(false)
      },
    })
  }

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-lg bg-card/80 backdrop-blur-xl border border-border/40 shadow-lg rounded-2xl">
        <DialogHeader>
          <DialogTitle className="text-xl font-bold text-foreground flex items-center gap-2">
            <Upload className="h-5 w-5 text-primary" /> Upload Data File
          </DialogTitle>
        </DialogHeader>

        <div className="flex flex-col items-center justify-center border-2 border-dashed border-border/40 rounded-xl py-10 px-6 mt-4 bg-muted/20 hover:bg-muted/30 transition-colors">
          <input
            type="file"
            accept=".csv, .xlsx, .pdf"
            onChange={handleFileChange}
            className="hidden"
            id="upload-file"
          />
          <label htmlFor="upload-file" className="cursor-pointer text-sm text-primary font-medium hover:underline">
            Click to select or drag a file here
          </label>
          {file && (
            <p className="mt-3 text-sm text-muted-foreground">
              Selected: <span className="font-semibold text-foreground">{file.name}</span>
            </p>
          )}
        </div>

        <div className="flex justify-end mt-6 gap-3">
          <Button variant="outline" onClick={onClose} className="rounded-lg bg-transparent">
            Cancel
          </Button>
          <Button onClick={handleUpload} disabled={!file || uploading} className="rounded-lg">
            {uploading ? "Uploading..." : "Upload"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

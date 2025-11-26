"use client"

import { useState, useEffect } from "react"
import { X, FileText, FileSpreadsheet, Shield, AlertTriangle, CheckCircle2, Plus, Edit, Sparkles, Loader2, ExternalLink, LinkIcon, Search, Database, Globe } from 'lucide-react'
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { useToast } from "@/hooks/use-toast"
import type { WatchlistEntry } from "@/lib/types"
import Fuse from "fuse.js"
import { db } from "@/lib/firebaseClient"
import { doc, getDoc, setDoc, updateDoc, collection, query, where, getDocs } from "firebase/firestore"
import { formatDateOnly, getReference } from "@/lib/data-formatters"
import { EntityRelationshipGraph } from "./entity-graph"
import { logAuditEvent } from "@/lib/audit-logger"
import { useAuth } from "@/lib/auth-context"

import { PDFDownloadLink } from "@react-pdf/renderer"
import { EntityReportPDF } from "@/components/reports/EntityReportPDF"
import { generateEntityExcel } from "@/lib/export-utils" 
import * as XLSX from "xlsx" 

import { pdf } from "@react-pdf/renderer";
import { exportToExcel, getCorporateFileName } from "@/lib/export-utils"; // Import new utils

interface EntityDetailModalProps {
    entity: WatchlistEntry
    onClose: () => void
    allEntities?: WatchlistEntry[]
    onUpdate?: () => void
}

export function EntityDetailModal({ entity, onClose, allEntities = [], onUpdate }: EntityDetailModalProps) {
    const [showNoteDialog, setShowNoteDialog] = useState(false)
    const [note, setNote] = useState("")
    const [highRisk, setHighRisk] = useState(entity.highRisk)
    const [blacklisted, setBlacklisted] = useState(entity.blacklisted)
    const [country, setCountry] = useState(entity.country || "Unknown")
    const [openCountryPopover, setOpenCountryPopover] = useState(false)
    const { toast } = useToast()
    const { user } = useAuth()
    const [isExportingPdf, setIsExportingPdf] = useState(false);

    const [aiInsights, setAiInsights] = useState<any>(null)
    const [loadingInsights, setLoadingInsights] = useState(false)
    const [insightsMeta, setInsightsMeta] = useState({ page: 1, total: 0, totalPages: 1 });

    const [linkedEntities, setLinkedEntities] = useState<WatchlistEntry[]>([])
    const [loadingRelationships, setLoadingRelationships] = useState(false)
    const [aiRelationships, setAiRelationships] = useState<any[]>([])
    const [loadingAiRelationships, setLoadingAiRelationships] = useState(false)

    useEffect(() => {
        if (entity && user) {
            logAuditEvent({ userId: user.uid, userEmail: user.email || "Unknown", action: "VIEW_ENTITY", entityId: entity.id, entityName: entity.entityName, details: `Viewed entity details for ${entity.entityName}`, })
        }
    }, [entity, user])

    async function loadAiInsights(page = 1) {
        if (!entity?.entityName) return;
        try {
            setLoadingInsights(true);

            const cleanName = entity.entityName.replace(/\(.*?\)/g, "").trim();

            const res = await fetch("/api/ai-insights", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ entityName: cleanName, page, pageSize: 5 }),
            });

            if (!res.ok) {
                console.error("AI Insights API failed")
                setLoadingInsights(false)
                // keep existing aiInsights if already loaded
                return
            }

            const json = await res.json();

            const safeArticles = Array.isArray(json?.articles)
                ? json.articles.map((a: any) => ({ title: a.title || "No Title", source: a.source || "Unknown", author: a.author, published: a.published, description: a.description, url: a.url, riskFlag: a.riskFlag }))
                : []

            setAiInsights({ summary: json.summary || "No summary provided.", riskIndicators: Array.isArray(json.riskIndicators) ? json.riskIndicators : [], globalContext: Array.isArray(json.globalContext) ? json.globalContext : [], articles: safeArticles, });

            setInsightsMeta({ page: json.page || 1, total: json.total || 0, totalPages: json.totalPages || 1 });

            setLoadingInsights(false);
        } catch (err) {
            console.error("loadAiInsights error", err);
            setLoadingInsights(false);
            toast({ title: "Error", description: "Could not load analysis." });
        }
    }

    const discoverAIRelationships = async () => {
        if (!entity.entityName) return

        setLoadingAiRelationships(true)
        let progressInterval: NodeJS.Timeout

        try {
            // Show progress updates
            let progress = 0
            progressInterval = setInterval(() => {
                progress += 10
                if (progress <= 90) {
                    console.log(`[v0] Relationship discovery progress: ${progress}%`)
                }
            }, 1500)

            const cacheRef = doc(db, "ai_relationships", entity.id)
            const cacheDoc = await getDoc(cacheRef)

            if (cacheDoc.exists()) {
                const cached = cacheDoc.data()
                const cacheAge = Date.now() - new Date(cached.timestamp).getTime()
                // Cache for 7 days
                if (cacheAge < 7 * 24 * 60 * 60 * 1000) {
                    clearInterval(progressInterval)
                    setAiRelationships(cached.relationships || [])
                    setLoadingAiRelationships(false)
                    return
                }
            }

            // --- FIX START: Clean the name before sending to AI ---
            // Removes text in parentheses (e.g. "ENRON (SIMULATED)" -> "ENRON")
            const cleanName = entity.entityName.replace(/\(.*?\)/g, "").trim();
            // --- FIX END ---

            // Call AI API to discover relationships
            const response = await fetch("/api/discover-relationships", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    entityName: cleanName, // Use clean name here
                    entityType: entity.entityType,
                    country: country,
                }),
            })

            if (!response.ok) {
                // Safely handle empty JSON on error
                const errorData = await response.json().catch(() => ({}));
                console.error("Discovery API Error Response:", errorData);
                // Don't throw, just return empty so UI doesn't crash
                setAiRelationships([]);
                clearInterval(progressInterval);
                setLoadingAiRelationships(false);
                return;
            }

            const data = await response.json()
            const relationships = data.relationships || []

            // Check which relationships exist in our database
            const enrichedRelationships = await Promise.all(
                relationships.map(async (rel: any) => {
                    // Search for this entity in Firestore
                    const entitiesRef = collection(db, "negative_listings")
                    const q = query(entitiesRef, where("entityName", "==", rel.name))
                    const querySnapshot = await getDocs(q)

                    return {
                        ...rel,
                        existsInDb: !querySnapshot.empty,
                        entityId: querySnapshot.empty ? null : querySnapshot.docs[0].id,
                    }
                }),
            )

            clearInterval(progressInterval)
            setAiRelationships(enrichedRelationships)

            // Cache the results
            await setDoc(cacheRef, {
                relationships: enrichedRelationships,
                timestamp: new Date().toISOString(),
            })

            toast({
                title: "Relationships Discovered",
                description: `Found ${enrichedRelationships.length} potential relationships`,
            })
        } catch (error: any) {
            if (progressInterval!) clearInterval(progressInterval)
            console.error("Error discovering relationships:", error)
            toast({
                title: "Discovery Failed",
                description: error.message || "Failed to discover relationships",
                variant: "destructive",
            })
        } finally {
            if (progressInterval!) clearInterval(progressInterval)
            setLoadingAiRelationships(false)
        }
    }

    const loadRelationships = async () => {
        if (!entity.id || allEntities.length === 0) return

        setLoadingRelationships(true)

        try {
            await Promise.all([loadFuzzyMatches(), discoverAIRelationships()])
        } catch (error: any) {
            console.error("Error loading relationships:", error)
            toast({ title: "Relationships Error", description: error.message || "Failed to load related entities", variant: "destructive", })
        } finally {
            setLoadingRelationships(false)
        }
    }

    const loadFuzzyMatches = async () => {
        const cacheRef = doc(db, "relationships", entity.id)
        const cacheDoc = await getDoc(cacheRef)

        if (cacheDoc.exists()) {
            const cached = cacheDoc.data()
            const relatedIds = cached.relatedIds || []
            const related = allEntities.filter((e) => relatedIds.includes(e.id))
            setLinkedEntities(related)
            return
        }

        const fuse = new Fuse(allEntities.filter((e) => e.id !== entity.id), { keys: ["entityName"], threshold: 0.3, includeScore: true, })

        const results = fuse.search(entity.entityName).slice(0, 5)
        const related = results.map((r) => r.item)
        setLinkedEntities(related)

        if (related.length > 0) {
            await setDoc(cacheRef, { relatedIds: related.map((e) => e.id), timestamp: new Date().toISOString(), })
        }
    }

    const handlePdfExport = async () => {
        setIsExportingPdf(true);
        try {
            // 1. Generate the blob manually
            const blob = await pdf(
                <EntityReportPDF
                    entity={entity}
                    exportedBy={user?.email || "Unknown"}
                />
            ).toBlob();

            // 2. Corporate Filename
            const filename = `BPMB_Entity_Profile_${entity.entityName.replace(/[^a-zA-Z0-9]/g, "")}_${new Date().toISOString().slice(0, 10)}.pdf`;

            // 3. Native Browser Download (No external library needed)
            const url = window.URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link); // Clean up
            window.URL.revokeObjectURL(url);

            // 4. Audit
            if (user) {
                await logAuditEvent({
                    userId: user.uid,
                    userEmail: user.email || "Unknown",
                    action: "EXPORT_PDF",
                    details: `Exported entity profile: ${entity.entityName}`,
                });
            }
            toast({ title: "Export Successful", description: "PDF report downloaded." });
        } catch (err) {
            console.error(err);
            toast({ title: "Export Failed", description: "Could not generate PDF.", variant: "destructive" });
        } finally {
            setIsExportingPdf(false);
        }
    };

    const handleExcelExport = () => {
        const filename = getCorporateFileName("Entity_Profile", entity.entityName);
        exportToExcel([entity], filename, user?.email || "Unknown");
        toast({ title: "Export Successful", description: "Excel file downloaded." });
    };

    // Helper to log PDF export (since PDFDownloadLink handles the file gen)
    const logPdfExport = async () => {
        if (user) {
            await logAuditEvent({
                userId: user.uid,
                userEmail: user.email || "Unknown",
                action: "EXPORT_PDF",
                entityId: entity.id,
                entityName: entity.entityName,
                details: `Exported entity ${entity.entityName} as PDF`,
            })
        }
        toast({ title: "PDF Exported", description: "Report generated successfully" })
    }

    const handleAddNote = async () => {
        if (!note.trim() || !entity.id) return;

        try {
            const timestamp = new Date().toLocaleString();
            const formatted = `${note.trim()} [${timestamp}]`;

            const entityRef = doc(db, "negative_listings", entity.id);
            const updated = entity.notes
                ? entity.notes + "\n" + formatted
                : formatted;

            await updateDoc(entityRef, {
                notes: updated,
                lastUpdated: new Date().toISOString(),
            });

            if (user) {
                await logAuditEvent({
                    userId: user.uid,
                    userEmail: user.email || "Unknown",
                    action: "ADD_NOTE",
                    entityId: entity.id,
                    entityName: entity.entityName,
                    details: `Added note to ${entity.entityName}`,
                });
            }

            toast({
                title: "Note Saved",
                description: "Your note has been added.",
            });

            setNote("");
            setShowNoteDialog(false);

            if (onUpdate) await onUpdate();
        } catch (error) {
            console.error(error);
            toast({
                title: "Save Failed",
                description: error.message,
                variant: "destructive",
            });
        }
    };

    const handleUpdateStatus = async () => {
        if (!entity.id) return

        try {
            const entityRef = doc(db, "negative_listings", entity.id)
            await updateDoc(entityRef, {
                highRisk,
                blacklisted,
                country: country === "Unknown" ? "" : country,
                lastUpdated: new Date().toISOString(),
            })

            if (user) {
                await logAuditEvent({
                    userId: user.uid,
                    userEmail: user.email || "Unknown",
                    action: "UPDATE_STATUS",
                    entityId: entity.id,
                    entityName: entity.entityName,
                    details: `Updated status: High Risk=${highRisk}, Blacklisted=${blacklisted}, Country=${country}`,
                })
            }

            toast({
                title: "Status Updated",
                description: `Entity status has been updated successfully.`,
            })

            if (onUpdate) {
                onUpdate()
            }
        } catch (error: any) {
            console.error("Error updating status:", error)
            toast({
                title: "Update Failed",
                description: error.message || "Failed to update entity status",
                variant: "destructive",
            })
        }
    }

    const countries = [
        "Unknown",
        "Afghanistan", "Albania", "Algeria", "Andorra", "Angola", "Antigua and Barbuda", "Argentina", "Armenia", "Australia", "Austria",
        "Azerbaijan", "Bahamas", "Bahrain", "Bangladesh", "Barbados", "Belarus", "Belgium", "Belize", "Benin", "Bhutan",
        "Bolivia", "Bosnia and Herzegovina", "Botswana", "Brazil", "Brunei", "Bulgaria", "Burkina Faso", "Burundi", "Cabo Verde", "Cambodia",
        "Cameroon", "Canada", "Central African Republic", "Chad", "Chile", "China", "Colombia", "Comoros", "Congo", "Costa Rica",
        "Croatia", "Cuba", "Cyprus", "Czech Republic", "Denmark", "Djibouti", "Dominica", "Dominican Republic", "Ecuador", "Egypt",
        "El Salvador", "Equatorial Guinea", "Eritrea", "Estonia", "Eswatini", "Ethiopia", "Fiji", "Finland", "France", "Gabon",
        "Gambia", "Georgia", "Germany", "Ghana", "Greece", "Grenada", "Guatemala", "Guinea", "Guinea-Bissau", "Guyana",
        "Haiti", "Honduras", "Hungary", "Iceland", "India", "Indonesia", "Iran", "Iraq", "Ireland", "Israel",
        "Italy", "Jamaica", "Japan", "Jordan", "Kazakhstan", "Kenya", "Kiribati", "Kosovo", "Kuwait", "Kyrgyzstan",
        "Laos", "Latvia", "Lebanon", "Lesotho", "Liberia", "Libya", "Liechtenstein", "Lithuania", "Luxembourg", "Madagascar",
        "Malawi", "Malaysia", "Maldives", "Mali", "Malta", "Marshall Islands", "Mauritania", "Mauritius", "Mexico", "Micronesia",
        "Moldova", "Monaco", "Mongolia", "Montenegro", "Morocco", "Mozambique", "Myanmar", "Namibia", "Nauru", "Nepal",
        "Netherlands", "New Zealand", "Nicaragua", "Niger", "Nigeria", "North Korea", "North Macedonia", "Norway", "Oman", "Pakistan",
        "Palau", "Palestine", "Panama", "Papua New Guinea", "Paraguay", "Peru", "Philippines", "Poland", "Portugal", "Qatar",
        "Romania", "Russia", "Rwanda", "Saint Kitts and Nevis", "Saint Lucia", "Saint Vincent and the Grenadines", "Samoa", "San Marino", "Sao Tome and Principe", "Saudi Arabia",
        "Senegal", "Serbia", "Seychelles", "Sierra Leone", "Singapore", "Slovakia", "Slovenia", "Solomon Islands", "Somalia", "South Africa",
        "South Korea", "South Sudan", "Spain", "Sri Lanka", "Sudan", "Suriname", "Sweden", "Switzerland", "Syria", "Taiwan",
        "Tajikistan", "Tanzania", "Thailand", "Timor-Leste", "Togo", "Tonga", "Trinidad and Tobago", "Tunisia", "Turkey", "Turkmenistan",
        "Tuvalu", "Uganda", "Ukraine", "United Arab Emirates", "United Kingdom", "United States", "Uruguay", "Uzbekistan", "Vanuatu", "Vatican City",
        "Venezuela", "Vietnam", "Yemen", "Zambia", "Zimbabwe"
    ]

    return (
        <>
            <Dialog open={true}>
                <DialogContent
                    showCloseButton={false}
                    onInteractOutside={(e) => e.preventDefault()}
                    className="!max-w-none w-[80vw] h-[90vh] overflow-y-auto rounded-2xl border-border/50 bg-card/95 backdrop-blur-xl"
                >
                    <DialogHeader>
                        <div className="flex items-start justify-between pb-6 border-b border-border/30">
                            <div className="space-y-3">
                                <DialogTitle className="text-4xl font-bold tracking-tight text-foreground">{entity.entityName}</DialogTitle>
                                <p className="text-base text-muted-foreground font-medium uppercase tracking-wide">{entity.entityType}</p>
                            </div>
                            <Button
                                variant="ghost"
                                size="icon"
                                onClick={onClose}
                                className="h-11 w-11 rounded-xl hover:bg-muted/50 transition-all duration-200"
                            >
                                <X className="h-5 w-5" />
                            </Button>
                        </div>
                    </DialogHeader>

                    <div className="space-y-8 mt-6">
                        <div className="flex items-center gap-3 flex-wrap">
                            {highRisk && (
                                <Badge className="bg-warning text-warning-foreground hover:bg-warning/90 text-base font-semibold px-5 py-2.5 rounded-lg gap-2">
                                    <AlertTriangle className="h-5 w-5" />
                                    High Risk
                                </Badge>
                            )}
                            {blacklisted && (
                                <Badge className="bg-destructive text-white hover:bg-destructive/90 text-base font-semibold px-5 py-2.5 rounded-lg gap-2">
                                    <Shield className="h-5 w-5" />
                                    Blacklisted
                                </Badge>
                            )}
                            {!highRisk && !blacklisted && (
                                <Badge className="bg-success text-success-foreground hover:bg-success/90 text-base font-semibold px-5 py-2.5 rounded-lg gap-2">
                                    <CheckCircle2 className="h-5 w-5" />
                                    Normal
                                </Badge>
                            )}
                        </div>

                        <Tabs defaultValue="entity-info" className="w-full">
                            <TabsList className="grid w-full grid-cols-4 rounded-xl bg-muted/30 p-2 h-auto gap-2">
                                <TabsTrigger
                                    value="entity-info"
                                    className="rounded-lg px-6 py-4 text-base font-semibold data-[state=active]:bg-background data-[state=active]:shadow-md transition-all duration-200"
                                >
                                    Entity Info
                                </TabsTrigger>
                                <TabsTrigger
                                    value="ai-insights"
                                    className="rounded-lg px-6 py-4 text-base font-semibold gap-2 data-[state=active]:bg-background data-[state=active]:shadow-md transition-all duration-200"
                                    onClick={() => loadAiInsights()}
                                >
                                    <Sparkles className="h-5 w-5" />
                                    AI Insights
                                </TabsTrigger>
                                <TabsTrigger
                                    value="relationships"
                                    className="rounded-lg px-6 py-4 text-base font-semibold gap-2 data-[state=active]:bg-background data-[state=active]:shadow-md transition-all duration-200"
                                    onClick={loadRelationships}
                                >
                                    <LinkIcon className="h-5 w-5" />
                                    Linked Entities
                                </TabsTrigger>
                                <TabsTrigger
                                    value="compliance"
                                    className="rounded-lg px-6 py-4 text-base font-semibold data-[state=active]:bg-background data-[state=active]:shadow-md transition-all duration-200"
                                >
                                    Compliance
                                </TabsTrigger>
                            </TabsList>

                            <TabsContent value="entity-info" className="space-y-8 mt-8">
                                <div className="p-6 rounded-xl bg-primary/10 border-2 border-primary/30">
                                    <h3 className="text-sm font-bold text-primary uppercase tracking-wider mb-2">Reference</h3>
                                    <p className="text-2xl font-mono text-foreground font-bold">{getReference(entity)}</p>
                                </div>
                                <div className="grid grid-cols-2 gap-6">
                                    <div className="space-y-3 p-7 rounded-xl bg-muted/30 border border-border/30">
                                        <h3 className="text-sm font-bold text-muted-foreground uppercase tracking-wider">Entity Type</h3>
                                        <p className="text-xl text-foreground font-semibold">{entity.entityType}</p>
                                    </div>
                                    <div className="space-y-3 p-7 rounded-xl bg-muted/30 border border-border/30">
                                        <h3 className="text-sm font-bold text-muted-foreground uppercase tracking-wider">Country</h3>
                                        <p className="text-xl text-foreground font-semibold">{country || "—"}</p>
                                    </div>
                                    <div className="space-y-3 p-7 rounded-xl bg-muted/30 border border-border/30">
                                        <h3 className="text-sm font-bold text-muted-foreground uppercase tracking-wider">
                                            Identification Number
                                        </h3>
                                        <p className="text-lg font-mono text-foreground font-semibold">
                                            {entity.identificationNumber || "—"}
                                        </p>
                                    </div>
                                    <div className="space-y-3 p-7 rounded-xl bg-muted/30 border border-border/30">
                                        <h3 className="text-sm font-bold text-muted-foreground uppercase tracking-wider">Date Added</h3>
                                        <p className="text-xl text-foreground font-semibold">{formatDateOnly(entity.dateAdded)}</p>
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-6">
                                    <div className="space-y-4">
                                        <h3 className="text-sm font-semibold text-foreground uppercase tracking-wide">Risk Assessment</h3>
                                        <div className="rounded-xl border border-primary/20 bg-primary/5 p-6 space-y-4 h-[200px]">
                                            <div className="flex items-center justify-between py-3 border-b border-border/30">
                                                <span className="text-sm text-muted-foreground font-medium">Risk Level</span>
                                                <span className="text-sm text-foreground font-semibold">
                                                    {highRisk || blacklisted ? "High" : "Normal"}
                                                </span>
                                            </div>
                                            <div className="flex items-center justify-between py-3 border-b border-border/30">
                                                <span className="text-sm text-muted-foreground font-medium">Blacklist Status</span>
                                                {blacklisted ? (
                                                    <Badge className="bg-destructive text-white hover:bg-destructive/90">Yes</Badge>
                                                ) : (
                                                    <span className="text-sm text-foreground font-semibold">No</span>
                                                )}
                                            </div>
                                            <div className="flex items-center justify-between py-3">
                                                <span className="text-sm text-muted-foreground font-medium">Last Updated</span>
                                                <span className="text-sm text-foreground font-semibold">
                                                    {entity.lastUpdated
                                                        ? formatDateOnly(entity.lastUpdated)
                                                        : formatDateOnly(entity.dateAdded)}
                                                </span>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="relative">
                                        <div className="absolute left-0 top-0 bottom-0 w-px bg-border/50" />
                                        <div className="pl-6 space-y-4">
                                            <div className="flex items-center justify-between">
                                                <h3 className="text-sm font-semibold text-foreground uppercase tracking-wide">Notes</h3>
                                                <p className="text-xs text-muted-foreground">Notes added via "Add Note" button appear here</p>
                                            </div>
                                            <div className="rounded-xl border border-border/30 bg-muted/20 p-6 h-[200px] overflow-y-auto">
                                                <div className="space-y-4 text-sm text-foreground whitespace-pre-line">
                                                    {(() => {
                                                        const raw = entity.notes || "";

                                                        // Extract notes in a stable pattern:
                                                        // Each note ends with a timestamp like: [11/23/2025, 6:12:30 PM]
                                                        const entries = raw.match(/(.+?)\s*\[(.*?)\]/g) || [];

                                                        return entries.map((entry, index) => {
                                                            const textMatch = entry.match(/^(.*?)\s*\[/);
                                                            const timeMatch = entry.match(/\[(.*?)\]/);

                                                            const text = textMatch ? textMatch[1].trim() : "";
                                                            const timestamp = timeMatch ? timeMatch[1] : "";

                                                            return (
                                                                <div
                                                                    key={index}
                                                                    className="p-3 rounded-xl border border-border/30 dark:border-neutral-700 bg-muted/20 dark:bg-neutral-900"
                                                                >
                                                                    <div className="font-medium">• {text}</div>
                                                                    <div className="text-xs text-muted-foreground mt-1">
                                                                        [{timestamp}]
                                                                    </div>
                                                                </div>
                                                            );
                                                        });
                                                    })()}
                                                </div>

                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </TabsContent>

                            <TabsContent value="ai-insights" className="space-y-8 mt-8">

                                {loadingInsights ? (
                                    <div className="rounded-xl border border-border/30 bg-muted/20 p-16 text-center">
                                        <Loader2 className="h-16 w-16 text-primary mx-auto mb-6 animate-spin" />
                                        <h3 className="text-2xl font-bold text-foreground mb-3">Loading AI Insights...</h3>
                                        <p className="text-base text-muted-foreground">Fetching structured compliance insights…</p>
                                    </div>
                                ) : aiInsights ? (
                                    <div className="space-y-8">
                                        <div className="text-xs text-gray-500 italic mb-3">
                                            ℹ️ Information gathered from public sources and analyzed by AI.
                                            Always verify with official sources for compliance decisions.
                                        </div>

                                        {/* EXECUTIVE SUMMARY */}
                                        <div className="rounded-xl border border-blue-200 bg-blue-50 dark:bg-blue-950/20 p-6 shadow-sm">
                                            <h3 className="text-lg font-semibold text-blue-900 dark:text-blue-200 mb-2">
                                                Executive Summary
                                            </h3>
                                            <p className="text-sm text-muted-foreground leading-relaxed">
                                                {aiInsights.summary}
                                            </p>
                                        </div>

                                        {/* RISK INDICATORS */}
                                        {aiInsights.riskIndicators?.length > 0 && (
                                            <div className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-900/20 p-6 shadow-sm">
                                                <h3 className="text-lg font-semibold text-amber-900 dark:text-amber-200 mb-3">
                                                    Risk Indicators Found
                                                </h3>
                                                <ul className="list-disc pl-6 space-y-2 text-sm text-foreground">
                                                    {aiInsights.riskIndicators.map((item, i) => (
                                                        <li key={i}>{item}</li>
                                                    ))}
                                                </ul>
                                            </div>
                                        )}

                                        {/* RECENT NEWS */}
                                        <div className="space-y-5">
                                            <h3 className="text-base font-bold uppercase tracking-wide text-foreground">
                                                Recent News Articles
                                            </h3>

                                            <div className="space-y-4">
                                                {aiInsights.articles.map((article, idx) => (
                                                    <div
                                                        key={idx}
                                                        className="p-6 rounded-xl border border-border/30 bg-muted/20 shadow-sm"
                                                    >
                                                        <div className="flex items-start justify-between gap-4">
                                                            <div className="flex-1">

                                                                <div className="flex items-center gap-3 mb-1">
                                                                    <span className="text-xs font-semibold text-primary">
                                                                        {article.source || "Unknown Source"}
                                                                    </span>
                                                                    <span className="text-xs text-muted-foreground">•</span>
                                                                    <span className="text-xs text-muted-foreground">
                                                                        {article.published
                                                                            ? new Date(article.published).toLocaleDateString("en-MY", {
                                                                                day: "numeric",
                                                                                month: "short",
                                                                                year: "numeric",
                                                                            })
                                                                            : "Unknown date"}
                                                                    </span>
                                                                </div>

                                                                <h4 className="text-base font-semibold text-foreground mb-2">
                                                                    {article.title}
                                                                </h4>

                                                                <p className="text-sm text-muted-foreground leading-relaxed mb-2">
                                                                    {article.description || "No description available."}
                                                                </p>

                                                                {article.url && (
                                                                    <a
                                                                        href={article.url}
                                                                        target="_blank"
                                                                        className="text-sm text-blue-600 dark:text-blue-400 font-medium hover:underline"
                                                                    >
                                                                        Read more ↗
                                                                    </a>
                                                                )}
                                                            </div>

                                                            {/* Right risks (small tags) */}
                                                            <div className="flex-shrink-0 w-40">
                                                                {article.riskFlag ? (
                                                                    <span className="block text-xs bg-amber-100 text-amber-800 px-2 py-1 rounded-md">
                                                                        {article.riskFlag}
                                                                    </span>
                                                                ) : (
                                                                    <span className="text-xs text-muted-foreground">
                                                                        No risk flags
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>

                                            {/* Pagination */}
                                            <div className="flex items-center justify-between pt-2">
                                                <span className="text-sm text-muted-foreground">
                                                    Page {insightsMeta.page} of {insightsMeta.totalPages}
                                                </span>

                                                <div className="flex gap-2">
                                                    <Button
                                                        variant="outline"
                                                        disabled={insightsMeta.page <= 1}
                                                        onClick={() => loadAiInsights(insightsMeta.page - 1)}
                                                        className="px-3 py-1 h-auto rounded-md"
                                                    >
                                                        ← Prev
                                                    </Button>

                                                    <Button
                                                        variant="outline"
                                                        disabled={insightsMeta.page >= insightsMeta.totalPages}
                                                        onClick={() => loadAiInsights(insightsMeta.page + 1)}
                                                        className="px-3 py-1 h-auto rounded-md"
                                                    >
                                                        Next →
                                                    </Button>
                                                </div>
                                            </div>
                                        </div>

                                        {/* INTERNATIONAL CONTEXT */}
                                        {aiInsights.globalContext?.length > 0 && (
                                            <div className="rounded-xl border border-neutral-300 bg-neutral-50 dark:bg-neutral-900/40 p-6 shadow-sm">
                                                <h3 className="text-lg font-semibold text-foreground mb-4">
                                                    International Context & Analysis
                                                </h3>

                                                <div className="space-y-4">
                                                    {aiInsights.globalContext.map((ctx, i) => (
                                                        <div
                                                            key={i}
                                                            className="p-4 rounded-lg border border-border/30 bg-muted/20"
                                                        >
                                                            <div className="flex items-start justify-between">
                                                                <div className="flex-1">
                                                                    <div className="flex items-center gap-3 mb-1">
                                                                        <span className="text-sm font-semibold">{ctx.source}</span>
                                                                        <span className="text-xs text-muted-foreground">•</span>
                                                                        <span className="text-xs text-muted-foreground">
                                                                            {ctx.published
                                                                                ? new Date(ctx.published).toLocaleDateString("en-MY", {
                                                                                    day: "numeric",
                                                                                    month: "short",
                                                                                    year: "numeric",
                                                                                })
                                                                                : "Unknown date"}
                                                                        </span>
                                                                    </div>

                                                                    <h4 className="text-base font-semibold">{ctx.title}</h4>

                                                                    {ctx.description && (
                                                                        <p className="text-sm text-muted-foreground mt-2">
                                                                            {ctx.description}
                                                                        </p>
                                                                    )}
                                                                </div>

                                                                {ctx.url ? (
                                                                    <a
                                                                        href={ctx.url}
                                                                        target="_blank"
                                                                        className="text-sm text-blue-600 dark:text-blue-400 hover:underline ml-4"
                                                                    >
                                                                        Read Source ↗
                                                                    </a>
                                                                ) : (
                                                                    <span className="text-xs text-muted-foreground ml-4 italic">
                                                                        No external link
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                ) : (
                                    <div className="rounded-xl border border-border/30 bg-muted/20 p-16 text-center">
                                        <Sparkles className="h-16 w-16 text-muted-foreground mx-auto mb-6" />
                                        <h3 className="text-2xl font-bold text-foreground mb-3">AI Insights</h3>
                                        <p className="text-base text-muted-foreground">Click this tab to load insights.</p>
                                    </div>
                                )}

                            </TabsContent>

                            <TabsContent value="relationships" className="space-y-8 mt-8">
                                {loadingRelationships || loadingAiRelationships ? (
                                    // ... (Keep existing loader)
                                    <div className="rounded-xl border border-border/30 bg-muted/20 p-16 text-center">
                                        <Loader2 className="h-16 w-16 text-primary mx-auto mb-6 animate-spin" />
                                        <h3 className="text-2xl font-bold text-foreground mb-3">Analyzing Connections...</h3>
                                        <p className="text-base text-muted-foreground">Scanning database and public records for associates, family, and businesses.</p>
                                    </div>
                                ) : (
                                    <div className="space-y-8 h-full">
                                        {/* 
                Use the New Graph Component.
                We pass BOTH linkedEntities (DB) and aiRelationships (Search) 
            */}
                                        <div className="h-[600px] w-full">
                                            <EntityRelationshipGraph
                                                centerEntity={entity}
                                                linkedEntities={linkedEntities}
                                                aiRelationships={aiRelationships}
                                            />
                                        </div>

                                        {/* List View for accessibility/details */}
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

                                            {/* Database Matches */}
                                            <div className="space-y-4">
                                                <h3 className="text-sm font-bold text-foreground uppercase tracking-wider flex items-center gap-2">
                                                    <Database className="w-4 h-4" /> Database Matches
                                                </h3>
                                                {linkedEntities.length === 0 ? (
                                                    <p className="text-sm text-muted-foreground italic">No internal matches found.</p>
                                                ) : (
                                                    linkedEntities.map(match => (
                                                        <div key={match.id} className="p-3 rounded-lg border border-border/40 bg-card">
                                                            <div className="font-medium text-sm">{match.entityName}</div>
                                                            <div className="text-xs text-muted-foreground">{match.entityType} • {match.country}</div>
                                                        </div>
                                                    ))
                                                )}
                                            </div>

                                            {/* AI Findings */}
                                            <div className="space-y-4">
                                                <h3 className="text-sm font-bold text-purple-600 dark:text-purple-400 uppercase tracking-wider flex items-center gap-2">
                                                    <Globe className="w-4 h-4" /> Web Findings
                                                </h3>
                                                    {/* Scroll-limited web findings */}
                                                    <div className="max-h-[260px] overflow-y-auto pr-2 space-y-3">
                                                        {aiRelationships.length === 0 ? (
                                                            <p className="text-sm text-muted-foreground italic">
                                                                No external relationships found.
                                                            </p>
                                                        ) : (
                                                            aiRelationships.map((rel, i) => (
                                                                <div
                                                                    key={i}
                                                                    className="p-3 rounded-md border bg-white"
                                                                >
                                                                    <div className="flex justify-between">
                                                                        <div className="font-medium text-gray-900">
                                                                            {rel.name}
                                                                        </div>
                                                                        <div className="text-xs text-purple-600 font-bold">
                                                                            {rel.relationship}
                                                                        </div>
                                                                    </div>

                                                                    <div className="text-xs text-gray-600 mt-1">
                                                                        {rel.details}
                                                                    </div>

                                                                    {rel.sourceUrl && (
                                                                        <a
                                                                            href={rel.sourceUrl}
                                                                            target="_blank"
                                                                            className="text-xs text-blue-600 underline mt-2 block"
                                                                        >
                                                                            View source
                                                                        </a>
                                                                    )}
                                                                </div>
                                                            ))
                                                        )}
                                                    </div>
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </TabsContent>

                            <TabsContent value="compliance" className="space-y-8 mt-8">
                                <div className="space-y-8">

                                    {/* --- TOP: Entity Info + Risk Classification (2 columns) --- */}
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

                                        {/* ENTITY INFO */}
                                        <div className="p-6 rounded-xl bg-white dark:bg-neutral-900 border border-border/40 dark:border-neutral-700 shadow-sm space-y-4">
                                            <h3 className="text-lg font-semibold text-foreground">Entity Information</h3>

                                            <div className="text-sm text-muted-foreground dark:text-neutral-300 space-y-2">
                                                <div className="flex justify-between">
                                                    <span>Date Added</span>
                                                    <span className="font-medium text-foreground">
                                                        {formatDateOnly(entity.dateAdded)}
                                                    </span>
                                                </div>

                                                <div className="flex justify-between">
                                                    <span>Source</span>
                                                    <span className="font-medium text-foreground">
                                                        {entity.source || "Manual Entry"}
                                                    </span>
                                                </div>

                                                <div className="flex justify-between">
                                                    <span>Last Updated</span>
                                                    <span className="font-medium text-foreground">
                                                        {entity.lastUpdated ? formatDateOnly(entity.lastUpdated) : formatDateOnly(entity.dateAdded)}
                                                    </span>
                                                </div>

                                                <div className="flex justify-between">
                                                    <span>Entity ID</span>
                                                    <span className="font-medium font-mono text-foreground">{entity.id}</span>
                                                </div>
                                            </div>
                                        </div>

                                        {/* RISK CLASSIFICATION */}
                                        <div className="p-6 rounded-xl bg-white dark:bg-neutral-900 border border-border/40 dark:border-neutral-700 shadow-sm space-y-4">
                                            <h3 className="text-lg font-semibold text-foreground">Risk Classification</h3>

                                            <div className="text-sm text-muted-foreground dark:text-neutral-300 space-y-3">
                                                <div className="flex justify-between">
                                                    <span>High Risk Status</span>
                                                    <Badge
                                                        className={
                                                            highRisk
                                                                ? "bg-warning text-black text-sm px-4 py-1.5"
                                                                : "bg-muted dark:bg-neutral-700 text-muted-foreground dark:text-neutral-300 text-sm px-4 py-1.5"
                                                        }
                                                    >
                                                        {highRisk ? "Yes" : "No"}
                                                    </Badge>
                                                </div>

                                                <div className="flex justify-between">
                                                    <span>Blacklist Status</span>
                                                    <Badge
                                                        className={
                                                            blacklisted
                                                                ? "bg-destructive text-white text-sm px-4 py-1.5"
                                                                : "bg-muted dark:bg-neutral-700 text-muted-foreground dark:text-neutral-300 text-sm px-4 py-1.5"
                                                        }
                                                    >
                                                        {blacklisted ? "Yes" : "No"}
                                                    </Badge>
                                                </div>

                                                <div className="flex justify-between">
                                                    <span>Overall Risk Level</span>
                                                    <Badge
                                                        className={
                                                            highRisk || blacklisted
                                                                ? "bg-destructive text-white text-sm px-4 py-1.5"
                                                                : "bg-success text-success-foreground text-sm px-4 py-1.5"
                                                        }
                                                    >
                                                        {highRisk || blacklisted ? "High" : "Normal"}
                                                    </Badge>
                                                </div>
                                            </div>
                                        </div>

                                    </div>

                                    {/* --- COMPLIANCE & AUDIT PANEL --- */}
                                    <div className="rounded-2xl p-6 bg-amber-50 dark:bg-neutral-800 border border-amber-200 dark:border-neutral-700 shadow-sm space-y-6">

                                        <div className="text-xl font-semibold text-amber-900 dark:text-amber-300 mb-4">
                                            Compliance & Audit Information
                                        </div>

                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

                                            {/* Data Source */}
                                            <div className="p-4 rounded-xl bg-white dark:bg-neutral-900 border border-border/40 dark:border-neutral-700 shadow-sm">
                                                <div className="flex items-start gap-3">
                                                    <span className="text-xl">📘</span>
                                                    <div>
                                                        <p className="font-semibold text-foreground">Data Source</p>
                                                        <p className="text-sm text-muted-foreground dark:text-neutral-300 mt-1">
                                                            This record is maintained in the BPMB Watchlist database based on compliance snapshots.
                                                        </p>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Compliance Notes */}
                                            <div className="p-4 rounded-xl bg-white dark:bg-neutral-900 border border-border/40 dark:border-neutral-700 shadow-sm">
                                                <div className="flex items-start gap-3">
                                                    <span className="text-xl">⚖️</span>
                                                    <div>
                                                        <p className="font-semibold text-foreground">Compliance Notes</p>
                                                        <p className="text-sm text-muted-foreground dark:text-neutral-300 mt-1">
                                                            Always verify with the latest compliance database or regulatory officer.
                                                        </p>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Audit Trail */}
                                            <div className="p-4 rounded-xl bg-white dark:bg-neutral-900 border border-border/40 dark:border-neutral-700 shadow-sm">
                                                <div className="flex items-start gap-3">
                                                    <span className="text-xl">🔍</span>
                                                    <div>
                                                        <p className="font-semibold text-foreground">Audit Trail</p>
                                                        <p className="text-sm text-muted-foreground dark:text-neutral-300 mt-1">
                                                            All system actions are logged automatically for regulatory audits.
                                                        </p>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Last Verification */}
                                            <div className="p-4 rounded-xl bg-white dark:bg-neutral-900 border border-border/40 dark:border-neutral-700 shadow-sm">
                                                <div className="flex items-start gap-3">
                                                    <span className="text-xl">🗓️</span>
                                                    <div>
                                                        <p className="font-semibold text-foreground">Last Verification</p>
                                                        <p className="text-sm text-muted-foreground dark:text-neutral-300 mt-1">
                                                            Database Snapshot: {entity.lastUpdated || "Unknown"} <br />
                                                            System Version: v2.1.0
                                                        </p>
                                                    </div>
                                                </div>
                                            </div>

                                        </div>
                                    </div>

                                    {/* --- ADDITIONAL NOTES --- */}
                                    <div className="space-y-4">
                                        <h3 className="text-lg font-semibold text-foreground">Additional Notes</h3>

                                        {(() => {
                                            const raw = entity.notes || "";
                                            const entries = raw.match(/(.+?)\s*\[(.*?)\]/g) || [];

                                            const handleDeleteNote = async (indexToRemove: number) => {
                                                const updatedEntries = entries.filter((_, i) => i !== indexToRemove);
                                                const updatedString = updatedEntries.join("\n");

                                                // 1. Get the content of the note being deleted for the log
                                                const deletedNoteContent = entries[indexToRemove] || "Unknown note";

                                                const entityRef = doc(db, "negative_listings", entity.id);
                                                await updateDoc(entityRef, {
                                                    notes: updatedString,
                                                    lastUpdated: new Date().toISOString(),
                                                });

                                                // 2. ADD THIS BLOCK: Log the audit event
                                                if (user) {
                                                    await logAuditEvent({
                                                        userId: user.uid,
                                                        userEmail: user.email || "Unknown",
                                                        action: "DELETE_NOTE",
                                                        entityId: entity.id,
                                                        entityName: entity.entityName,
                                                        details: `Deleted note: "${deletedNoteContent.substring(0, 30)}..."`, // Logs first 30 chars
                                                    });
                                                }

                                                if (onUpdate) await onUpdate();
                                                toast({ title: "Note Deleted", description: "The note has been removed." });
                                            };

                                            return entries.map((entry, index) => {
                                                const text = entry.match(/^(.*?)\s*\[/)?.[1]?.trim() || "";
                                                const timestamp = entry.match(/\[(.*?)\]/)?.[1] || "";

                                                return (
                                                    <div
                                                        key={index}
                                                        className="p-3 rounded-xl border border-border/30 dark:border-neutral-700 bg-muted/20 dark:bg-neutral-900 relative"
                                                    >
                                                        {/* Delete Button */}
                                                        <button
                                                            className="absolute right-3 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-lg bg-red-100 dark:bg-red-200 text-red-600 text-xs font-semibold hover:bg-red-200 hover:scale-105 transition-all"
                                                            onClick={() => handleDeleteNote(index)}
                                                        >
                                                            🗑️ Delete
                                                        </button>

                                                        {/* Content */}
                                                        <div className="font-medium text-foreground">• {text}</div>
                                                        <div className="text-xs text-muted-foreground dark:text-neutral-300 mt-1">
                                                            [{timestamp}]
                                                        </div>
                                                    </div>
                                                );
                                            });
                                        })()}
                                    </div>

                                </div>
                            </TabsContent>
                        </Tabs>

                        <div className="space-y-5 pt-6 border-t border-border/30">
                            <h3 className="text-sm font-semibold text-foreground uppercase tracking-wide">Actions</h3>
                            <div className="flex flex-wrap gap-3">
                                <Button
                                    onClick={() => setShowNoteDialog(true)}
                                    className="gap-2 rounded-xl bg-primary hover:bg-primary/90 shadow-lg shadow-primary/20"
                                >
                                    <Plus className="h-4 w-4" />
                                    Add Note
                                </Button>
                                <div className="flex items-center gap-2">
                                    <Popover open={openCountryPopover} onOpenChange={setOpenCountryPopover}>
                                        <PopoverTrigger asChild>
                                            <Button
                                                key={country}
                                                variant="outline"
                                                className="justify-between">
                                                {country || "Country"}
                                                <Search className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                                            </Button>
                                        </PopoverTrigger>
                                        <PopoverContent className="w-[200px] p-0 rounded-xl border-border/50 bg-card/95 backdrop-blur-xl">
                                            <Command>
                                                <CommandInput placeholder="Search country..." className="h-9" />
                                                <CommandList>
                                                    <CommandEmpty>No country found.</CommandEmpty>
                                                    <CommandGroup className="max-h-[300px] overflow-y-auto">
                                                        {countries.map((c) => (
                                                            <CommandItem
                                                                key={c}
                                                                value={c}
                                                                onSelect={() => {
                                                                    setCountry(c)
                                                                    setOpenCountryPopover(false)
                                                                }}
                                                            >
                                                                {c}
                                                            </CommandItem>
                                                        ))}
                                                    </CommandGroup>
                                                </CommandList>
                                            </Command>
                                        </PopoverContent>
                                    </Popover>
                                    <Select value={highRisk ? "yes" : "no"} onValueChange={(val) => setHighRisk(val === "yes")}>
                                        <SelectTrigger className="w-[140px] rounded-xl border-border/50">
                                            <SelectValue placeholder="High Risk" />
                                        </SelectTrigger>
                                        <SelectContent className="rounded-xl border-border/50 bg-card/95 backdrop-blur-xl">
                                            <SelectItem value="no">Normal</SelectItem>
                                            <SelectItem value="yes">High Risk</SelectItem>
                                        </SelectContent>
                                    </Select>
                                    <Select value={blacklisted ? "yes" : "no"} onValueChange={(val) => setBlacklisted(val === "yes")}>
                                        <SelectTrigger className="w-[140px] rounded-xl border-border/50">
                                            <SelectValue placeholder="Blacklist" />
                                        </SelectTrigger>
                                        <SelectContent className="rounded-xl border-border/50 bg-card/95 backdrop-blur-xl">
                                            <SelectItem value="no">Not Blacklisted</SelectItem>
                                            <SelectItem value="yes">Blacklisted</SelectItem>
                                        </SelectContent>
                                    </Select>
                                    <Button
                                        onClick={handleUpdateStatus}
                                        variant="outline"
                                        className="gap-2 rounded-xl border-border/50 hover:bg-accent/10 bg-transparent"
                                    >
                                        <Edit className="h-4 w-4" />
                                        Update Status
                                    </Button>
                                </div>
                            </div>
                        </div>

                        <div className="space-y-5 pt-8 border-t border-border/30">
                            <h3 className="text-base font-bold text-foreground uppercase tracking-wider">Export Options</h3>
                            <div className="flex flex-wrap gap-4">

                                {/* PDF Button (Stable) */}
                                <Button
                                    variant="outline"
                                    onClick={handlePdfExport}
                                    disabled={isExportingPdf}
                                    className="gap-2 rounded-xl border-border/50 hover:bg-accent/10 hover:border-accent/50 transition-all duration-200 text-base px-6 py-3 h-auto"
                                >
                                    {isExportingPdf ? <Loader2 className="h-5 w-5 animate-spin" /> : <FileText className="h-5 w-5" />}
                                    {isExportingPdf ? "Generating Report..." : "Export as PDF"}
                                </Button>

                                {/* Excel Button */}
                                <Button
                                    variant="outline"
                                    onClick={handleExcelExport}
                                    className="gap-2 rounded-xl border-border/50 hover:bg-accent/10 hover:border-accent/50 transition-all duration-200 text-base px-6 py-3 h-auto"
                                >
                                    <FileSpreadsheet className="h-5 w-5" />
                                    Export as Excel
                                </Button>
                            </div>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>

            {showNoteDialog && (
                <Dialog open={showNoteDialog} onOpenChange={setShowNoteDialog}>
                    <DialogContent className="max-w-md rounded-2xl border-border/50 bg-card/95 backdrop-blur-xl">
                        <DialogHeader>
                            <DialogTitle className="text-xl font-bold">Add Note</DialogTitle>
                        </DialogHeader>
                        <div className="space-y-4 mt-4">
                            <div className="space-y-2">
                                <Label htmlFor="note" className="text-sm font-semibold">
                                    Note
                                </Label>
                                <Textarea
                                    id="note"
                                    placeholder="Enter your note here..."
                                    value={note}
                                    onChange={(e) => setNote(e.target.value)}
                                    className="min-h-[120px] rounded-xl border-border/50 bg-background/50"
                                />
                            </div>
                            <div className="flex gap-3 justify-end">
                                <Button
                                    variant="outline"
                                    onClick={() => setShowNoteDialog(false)}
                                    className="rounded-xl border-border/50"
                                >
                                    Cancel
                                </Button>
                                <Button
                                    onClick={handleAddNote}
                                    disabled={!note.trim()}
                                    className="rounded-xl bg-primary hover:bg-primary/90"
                                >
                                    Save Note
                                </Button>
                            </div>
                        </div>
                    </DialogContent>
                </Dialog>
            )}
        </>
    )
}

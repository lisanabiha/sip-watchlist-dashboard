"use client"

import { useState, useEffect } from "react"
import { useRouter } from 'next/navigation'
import { Search, Upload, Download, Moon, Sun, TrendingUp, AlertTriangle, Shield, Globe, LogOut, User, Filter, Sparkles, Settings, X } from 'lucide-react'

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Switch } from "@/components/ui/switch"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
    DropdownMenuCheckboxItem,
} from "@/components/ui/dropdown-menu"
import { WatchlistTable } from "@/components/watchlist-table"
import { CountUp } from "@/components/count-up"
import { useAuth } from "@/lib/auth-context"
import { useToast } from "@/hooks/use-toast"
import type { WatchlistEntry } from "@/lib/types"
import { UploadModal } from "@/components/upload-modal"
import { db } from "@/lib/firebaseClient"
import { EntityDetailModal } from "@/components/entity-detail-modal"
import { normalizeEntityData } from "@/lib/firestore"
import jsPDF from "jspdf"
import autoTable from "jspdf-autotable"
import * as XLSX from "xlsx"
import Fuse from "fuse.js"
import { formatDateOnly, getReference } from "@/lib/data-formatters"
import { isAdmin } from "@/lib/auth-utils"
import { logAuditEvent } from "@/lib/audit-logger"
import { doc, getDoc, setDoc, updateDoc, collection, onSnapshot, query, where, getDocs} from "firebase/firestore"

export default function WatchlistDashboard() {

    const [searchQuery, setSearchQuery] = useState("")

    const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
        if (typeof window !== "undefined") {
            const savedTheme = localStorage.getItem("theme")
            return savedTheme === "dark"
        }
        return false
    })
    const [data, setData] = useState<WatchlistEntry[]>([])
    const [loading, setLoading] = useState(true)
    const [filterEntityType, setFilterEntityType] = useState<string[]>([])
    const [filterRiskLevel, setFilterRiskLevel] = useState<string[]>([])
    const [filterBlacklisted, setFilterBlacklisted] = useState<boolean | null>(null)
    const { user, isLoading: authLoading, logout } = useAuth()
    const { toast } = useToast()
    const router = useRouter()
    const [showUploadModal, setShowUploadModal] = useState(false)
    const [selectedEntity, setSelectedEntity] = useState<WatchlistEntry | null>(null)
    const [useMagicSearch, setUseMagicSearch] = useState(false)
    const [magicSearchResults, setMagicSearchResults] = useState<WatchlistEntry[]>([])
    const [loadingMagicSearch, setLoadingMagicSearch] = useState(false)
    const [resetPageTrigger, setResetPageTrigger] = useState<string>("")
    const [aiEnabled, setAiEnabled] = useState(false)
    const [showMagicModal, setShowMagicModal] = useState(false)

    const userIsAdmin = isAdmin(user?.email)

    useEffect(() => {
        if (isDarkMode) {
            document.documentElement.classList.add("dark")
            localStorage.setItem("theme", "dark")
        } else {
            document.documentElement.classList.remove("dark")
            localStorage.setItem("theme", "light")
        }
    }, [isDarkMode])

    useEffect(() => {
        if (authLoading) return
        if (!user) router.push("/login")
    }, [user, authLoading, router])

    useEffect(() => {
        if (authLoading || !user) return

        try {
            const unsubscribe = onSnapshot(collection(db, "negative_listings"), (snapshot) => {
                const entities = snapshot.docs.map((doc) => {
                    const rawData = { id: doc.id, ...doc.data() }
                    return normalizeEntityData(rawData)
                })

                setData(entities)
                setLoading(false)
                console.log("🔥 Firestore updated in real-time:", entities.length, "entities")
            })

            return () => unsubscribe()
        } catch (err) {
            console.error("❌ Firestore listener error:", err)
        }
    }, [user, authLoading])

    const totalEntries = data.length
    const blacklistedCount = data.filter((e) => e.blacklisted).length
    const highRiskCount = data.filter((e) => e.highRisk).length
    const malaysianCount = data.filter((e) => {
        const c = e.country?.toLowerCase() || ""
        const id = e.identificationNumber || ""
        return c.includes("malaysia") || /^\d{6}-\d{2}-\d{4}$/.test(id)
    }).length

    const performMagicSearch = async (query: string) => {
        if (!query.trim()) {
            setUseMagicSearch(false)
            setMagicSearchResults([])
            return
        }

        setLoadingMagicSearch(true)

        try {
            // FIRST: LOCAL fuzzy search (cheap + instant)
            const fuse = new Fuse(data, {
                keys: ["entityName", "entityType", "country", "identificationNumber"],
                threshold: 0.4,
                includeScore: true,
            })

            const fuseResults = fuse.search(query).map((r) => r.item)

            //
            // -----------------------------------------------------
            // CASE 1 — Fuse found something (re-rank the candidates)
            // -----------------------------------------------------
            //
            if (fuseResults.length > 0 && aiEnabled) {
                try {
                    const response = await fetch("/api/magic-search", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            query,
                            entities: fuseResults.slice(0, 50), // allow up to 50 for ranking
                        }),
                    })

                    if (response.ok) {
                        const { rankedEntities } = await response.json()

                        if (rankedEntities && rankedEntities.length > 0) {
                            setMagicSearchResults(rankedEntities)
                            setUseMagicSearch(true)

                            toast({
                                title: "✨ AI Search Results",
                                description: "AI re-ranked results for better relevance.",
                            })
                        } else if (aiEnabled) {
                            // fallback to fuse results
                            setMagicSearchResults(fuseResults)
                            setUseMagicSearch(true)
                        }
                    } else if (aiEnabled) {
                        setMagicSearchResults(fuseResults)
                        setUseMagicSearch(true)
                    }
                } catch (err) {
                    toast({
                        title: "AI Fallback",
                        description: "AI unavailable — showing local results instead.",
                        variant: "destructive",
                    })
                    setMagicSearchResults(fuseResults)
                    setUseMagicSearch(true)
                }
            }

            //
            // -----------------------------------------------------
            // CASE 2 — Fuse found NOTHING → send LARGE batch to AI
            // Semantic search mode (SEA, corruption, bribery, etc.)
            // -----------------------------------------------------
            //
            else {
                try {
                    const response = await fetch("/api/magic-search", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            query,
                            entities: data.slice(0, 50), // give AI a broad dataset
                        }),
                    })

                    if (response.ok) {
                        const { rankedEntities } = await response.json()
                        if (rankedEntities && rankedEntities.length > 0) {
                            setMagicSearchResults(rankedEntities)
                            setUseMagicSearch(true)

                            toast({
                                title: "✨ AI Semantic Search",
                                description: "AI expanded search beyond literal keywords.",
                            })
                        } else {
                            setUseMagicSearch(false)
                            setMagicSearchResults([])
                        }
                    }
                } catch (err) {
                    console.error("AI full semantic search failed:", err)
                    setUseMagicSearch(false)
                }
            }

        } catch (error) {
            console.error("Magic search error:", error)
            setUseMagicSearch(false)
        } finally {
            setLoadingMagicSearch(false)
        }
    }

    useEffect(() => {
        const timer = setTimeout(() => {
            if (searchQuery.length > 2) {
                if (aiEnabled) {
                    performMagicSearch(searchQuery)
                } else {
                    const fuse = new Fuse(data, {
                        keys: ["entityName", "entityType", "country", "identificationNumber"],
                        threshold: 0.3,
                    })
                    const results = fuse.search(searchQuery).map(r => r.item)
                    setMagicSearchResults(results)
                    setUseMagicSearch(true)
                }
            } else {
                setUseMagicSearch(false)
                setMagicSearchResults([])
            }
        }, 500)

        return () => clearTimeout(timer)
    }, [searchQuery, data])

    const filteredData = (() => {
        const baseData = useMagicSearch ? magicSearchResults : data

        return baseData.filter((e) => {
            const q = searchQuery.toLowerCase()

            const matchesSearch =
                useMagicSearch ||
                (e.entityName?.toLowerCase() || "").includes(q) ||
                (e.entityType?.toLowerCase() || "").includes(q) ||
                (e.country?.toLowerCase() || "").includes(q) ||
                (e.identificationNumber?.toLowerCase() || "").includes(q)

            const matchesEntityType = filterEntityType.length === 0 || filterEntityType.includes(e.entityType)

            const matchesRisk =
                filterRiskLevel.length === 0 ||
                (filterRiskLevel.includes("High") && e.highRisk) ||
                (filterRiskLevel.includes("Normal") && !e.highRisk && !e.blacklisted)

            const matchesBlacklisted = filterBlacklisted === null || e.blacklisted === filterBlacklisted

            return matchesSearch && matchesEntityType && matchesRisk && matchesBlacklisted
        })
    })()

    const handleRowClick = (entity: WatchlistEntry) => {
        setSelectedEntity(entity)
    }

    const refreshSelectedEntity = async () => {
        if (!selectedEntity) return

        const entityRef = doc(db, "negative_listings", selectedEntity.id)
        const fresh = await getDoc(entityRef)

        if (fresh.exists()) {
            setSelectedEntity(normalizeEntityData({ id: fresh.id, ...fresh.data() }))
        }
    }

    useEffect(() => {
        refreshSelectedEntity()
    }, [data])

    // Helper to load image as Base64
    const getBase64ImageFromURL = (url: string): Promise<string> => {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.setAttribute("crossOrigin", "anonymous");
            img.src = url;
            img.onload = () => {
                const canvas = document.createElement("canvas");
                canvas.width = img.width;
                canvas.height = img.height;
                const ctx = canvas.getContext("2d");
                ctx?.drawImage(img, 0, 0);
                const dataURL = canvas.toDataURL("image/png");
                resolve(dataURL);
            };
            img.onerror = error => reject(error);
        });
    }

    const handleExportPDF = async () => {
        const doc = new jsPDF({ orientation: "landscape" })
        const now = new Date();
        const timestamp = now.toLocaleString("en-MY", {
            day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true
        });
        const exporter = user?.email || "System"

        // 1. PRE-LOAD LOGO (This fixes the missing logo issue)
        let logoBase64 = "";
        try {
            logoBase64 = await getBase64ImageFromURL("/bpmb-logo.png");
        } catch (e) {
            console.error("Logo not found, proceeding without it");
        }

        const tableHead = [["#", "Name", "Reference", "Country", "ID Info", "High Risk", "Blacklisted", "Last Updated"]]
        const tableBody = filteredData.map((e, index) => [
            index + 1, e.entityName, getReference(e), e.country || "—", e.identificationNumber || "—",
            e.highRisk ? "YES" : "No", e.blacklisted ? "YES" : "No", formatDateOnly(e.lastUpdated || e.dateAdded),
        ])

        autoTable(doc, {
            head: tableHead, body: tableBody, startY: 45, margin: { top: 20 },
            theme: 'grid',
            headStyles: { fillColor: [209, 26, 42], textColor: 255, fontStyle: 'bold', halign: 'center' },
            styles: { fontSize: 9, cellPadding: 3, valign: 'middle' },

            didDrawPage: (data) => {
                if (data.pageNumber === 1) {
                    // 2. USE BASE64 LOGO
                    if (logoBase64) {
                        doc.addImage(logoBase64, 'PNG', 14, 10, 35, 15);
                    }
                    doc.setFont("helvetica", "bold"); doc.setFontSize(22); doc.setTextColor(209, 26, 42);
                    doc.text("BPMB NEGATIVE LISTINGS", 283, 18, { align: 'right' });
                    doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.setTextColor(60);
                    doc.text(`As of: ${timestamp}`, 283, 24, { align: 'right' });
                    doc.setFontSize(9); doc.setTextColor(100);
                    doc.text(`Exported by: ${exporter}`, 283, 29, { align: 'right' });
                    doc.setDrawColor(209, 26, 42); doc.setLineWidth(0.5);
                    doc.line(14, 35, 283, 35);
                }
            }
        })
        doc.save(`BPMB_Watchlist_Full_${now.toISOString().slice(0, 10)}.pdf`)
    }

    const handleExportExcel = async () => {
        const wb = XLSX.utils.book_new()
        const ws = XLSX.utils.json_to_sheet(filteredData)

        XLSX.utils.book_append_sheet(wb, ws, "Watchlist")
        XLSX.writeFile(wb, "watchlist.xlsx")

        if (user) {
            logAuditEvent({
                userId: user.uid,
                userEmail: user.email || "Unknown",
                action: "EXPORT_EXCEL",
                details: "Exported watchlist as Excel",
            })
        }
    }

    const handleUpload = () => {
        setShowUploadModal(true)

        if (user) {
            logAuditEvent({
                userId: user.uid,
                userEmail: user.email || "Unknown",
                action: "OPEN_UPLOAD_MODAL",
                details: "Opened upload modal",
            })
        }
    }

    const handleLogout = async () => {
        logout()
        toast({
            title: "Logged out",
            description: "You have been logged out successfully.",
        })
        router.push("/login")

        if (user) {
            logAuditEvent({
                userId: user.uid,
                userEmail: user.email || "Unknown",
                action: "LOGOUT",
                details: "User logged out",
            })
        }
    }

    const toggleDarkMode = () => {
        setIsDarkMode((prev) => !prev)
    }

    const toggleEntityType = (type: string) => {
        setFilterEntityType((prev) => (prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type]))
    }

    const toggleRiskLevel = (level: string) => {
        setFilterRiskLevel((prev) => (prev.includes(level) ? prev.filter((l) => l !== level) : [...prev, level]))
    }

    const clearFilters = () => {
        setFilterEntityType([])
        setFilterRiskLevel([])
        setFilterBlacklisted(null)
    }

    const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const value = e.target.value
        setSearchQuery(value)
        setResetPageTrigger(Date.now().toString())
    }

    if (authLoading || loading) {
        return (
            <div className="min-h-screen flex flex-col items-center justify-center bg-background">
                <div className="animate-spin rounded-full h-12 w-12 border-4 border-primary/30 border-t-primary" />
                <p className="mt-4 text-sm font-medium text-muted-foreground">Loading dashboard data...</p>
            </div>
        )
    }

    return (
        <div className="min-h-screen bg-background">
            <header className="border-b border-border/50 bg-card/50 backdrop-blur-xl sticky top-0 z-50">
                <div className="container mx-auto px-8 py-6">
                    <div className="flex items-center justify-between">
                        <div className="space-y-1">
                            <h1 className="text-3xl font-bold tracking-tight text-foreground">BPMB Watchlist Dashboard</h1>
                            <p className="text-sm text-muted-foreground font-medium">Enterprise Compliance Monitoring System</p>
                        </div>

                        <div className="flex flex-col items-end gap-3">
                            <div className="flex items-center gap-3">
                                <Button
                                    variant="outline"
                                    size="icon"
                                    onClick={toggleDarkMode}
                                    className="h-10 w-10 rounded-xl border-border/50 hover:bg-accent/10 hover:border-accent/50 bg-transparent"
                                >
                                    {isDarkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                                </Button>

                                {userIsAdmin && (
                                    <Button
                                        variant="outline"
                                        onClick={handleUpload}
                                        className="gap-2 rounded-xl border-border/50 hover:bg-accent/10 hover:border-accent/50 bg-transparent"
                                    >
                                        <Upload className="h-4 w-4" /> Upload PDF
                                    </Button>
                                )}

                                <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                        <Button className="gap-2 rounded-xl bg-primary hover:bg-primary/90 shadow-lg shadow-primary/20">
                                            <Download className="h-4 w-4" /> Export
                                        </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end" className="w-48 rounded-xl border-border/50 bg-card/95 backdrop-blur-xl">
                                        <DropdownMenuLabel className="font-semibold">Export Options</DropdownMenuLabel>
                                        <DropdownMenuSeparator />
                                        <DropdownMenuItem onClick={handleExportPDF} className="gap-2 cursor-pointer rounded-lg">
                                            <Download className="h-4 w-4" /> Export as PDF
                                        </DropdownMenuItem>
                                        <DropdownMenuItem onClick={handleExportExcel} className="gap-2 cursor-pointer rounded-lg">
                                            <Download className="h-4 w-4" /> Export as Excel
                                        </DropdownMenuItem>
                                    </DropdownMenuContent>
                                </DropdownMenu>

                                <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                        <Button variant="outline" size="icon" className="h-10 w-10 rounded-xl border-border/50 hover:bg-accent/10 hover:border-accent/50 bg-transparent">
                                            <User className="h-4 w-4" />
                                        </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end" className="w-56 rounded-xl border-border/50 bg-card/95 backdrop-blur-xl">
                                        <DropdownMenuLabel className="font-semibold">My Account</DropdownMenuLabel>
                                        <DropdownMenuSeparator />
                                        {userIsAdmin && (
                                            <>
                                                <DropdownMenuItem onClick={() => router.push("/audit-logs")} className="gap-2 cursor-pointer rounded-lg">
                                                    <Shield className="h-4 w-4" /> Audit Trail
                                                </DropdownMenuItem>
                                                <DropdownMenuSeparator />
                                            </>
                                        )}
                                        <DropdownMenuItem onClick={() => router.push("/settings")} className="gap-2 cursor-pointer rounded-lg">
                                            <Settings className="h-4 w-4" /> Settings
                                        </DropdownMenuItem>
                                        <DropdownMenuItem onClick={handleLogout} className="gap-2 cursor-pointer rounded-lg">
                                            <LogOut className="h-4 w-4" /> Logout
                                        </DropdownMenuItem>
                                    </DropdownMenuContent>
                                </DropdownMenu>
                            </div>

                            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-muted/20 border border-border/30">
                                <User className="h-3.5 w-3.5 text-muted-foreground" />
                                <span className="text-xs font-medium text-muted-foreground">Welcome, {user?.email || "Guest"}</span>
                            </div>
                        </div>
                    </div>
                </div>
            </header>

            {showMagicModal && (
                <div
                    className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200"
                    onClick={() => setShowMagicModal(false)}
                >
                    <div
                        className="bg-card border border-border/50 rounded-2xl shadow-2xl w-full max-w-2xl animate-in zoom-in-95 duration-200"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between p-6 border-b border-border/50">
                            <div className="flex items-center gap-3">
                                <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-primary/20 to-primary/10 flex items-center justify-center">
                                    <Sparkles className="h-5 w-5 text-primary" />
                                </div>
                                <div>
                                    <h2 className="text-xl font-semibold text-foreground">Magic AI Search</h2>
                                    <p className="text-sm text-muted-foreground">Advanced semantic search powered by AI</p>
                                </div>
                            </div>
                            <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => setShowMagicModal(false)}
                                className="h-9 w-9 rounded-lg hover:bg-accent/50"
                            >
                                <X className="h-4 w-4" />
                            </Button>
                        </div>

                        <div className="p-6 space-y-6">
                            <div className="flex items-center justify-between p-4 bg-muted/30 rounded-xl border border-border/30">
                                <div className="flex items-center gap-3">
                                    <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center">
                                        <Sparkles className="h-4 w-4 text-primary" />
                                    </div>
                                    <div>
                                        <p className="text-sm font-semibold text-foreground">AI-Powered Search</p>
                                        <p className="text-xs text-muted-foreground">Enable semantic search & intelligent ranking</p>
                                    </div>
                                </div>
                                <Switch
                                    checked={aiEnabled}
                                    onCheckedChange={setAiEnabled}
                                    className="data-[state=checked]:bg-primary"
                                />
                            </div>

                            <div className="space-y-2">
                                <label className="text-sm font-medium text-foreground">Search Query</label>
                                <div className="relative">
                                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
                                    <Input
                                        placeholder="e.g., corruption, Malaysia, high-risk companies..."
                                        value={searchQuery}
                                        onChange={handleSearchChange}
                                        className="pl-12 h-14 text-base rounded-xl border-border/50 focus-visible:ring-primary/30 bg-background"
                                    />
                                </div>
                                <p className="text-xs text-muted-foreground">
                                    {aiEnabled
                                        ? "AI will understand context and find semantically related entities"
                                        : "Standard fuzzy search across entity names, types, and countries"
                                    }
                                </p>
                            </div>

                            {loadingMagicSearch && (
                                <div className="space-y-2">
                                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                        <div className="animate-spin rounded-full h-4 w-4 border-2 border-primary/30 border-t-primary" />
                                        <span>{aiEnabled ? "AI is analyzing entities..." : "Searching..."}</span>
                                    </div>
                                    <div className="w-full h-2 bg-muted/50 rounded-full overflow-hidden">
                                        <div className="h-full bg-gradient-to-r from-primary/50 to-primary animate-pulse" style={{ width: '70%' }} />
                                    </div>
                                </div>
                            )}

                            {useMagicSearch && !loadingMagicSearch && (
                                <div className="p-4 bg-primary/5 border border-primary/20 rounded-xl">
                                    <div className="flex items-start gap-3">
                                        <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                                            <Sparkles className="h-4 w-4 text-primary" />
                                        </div>
                                        <div className="flex-1">
                                            <p className="text-sm font-semibold text-foreground">
                                                Found {magicSearchResults.length} {magicSearchResults.length === 1 ? 'result' : 'results'}
                                            </p>
                                            <p className="text-xs text-muted-foreground mt-1">
                                                {aiEnabled
                                                    ? "Results are ranked by AI relevance"
                                                    : "Results are sorted by best match"
                                                }
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>

                        <div className="flex items-center justify-end gap-3 p-6 border-t border-border/50 bg-muted/20">
                            <Button
                                variant="outline"
                                onClick={() => setShowMagicModal(false)}
                                className="rounded-xl"
                            >
                                Close
                            </Button>
                            <Button
                                onClick={() => {
                                    performMagicSearch(searchQuery)
                                    setShowMagicModal(false)
                                }}
                                disabled={!searchQuery.trim() || loadingMagicSearch}
                                className="rounded-xl bg-primary hover:bg-primary/90 shadow-lg shadow-primary/20 gap-2"
                            >
                                <Sparkles className="h-4 w-4" />
                                {loadingMagicSearch ? 'Searching...' : 'Search'}
                            </Button>
                        </div>
                    </div>
                </div>
            )}

            <main className="container mx-auto px-8 py-10">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-10">
                    <Card className="border-border/50 bg-card/50 backdrop-blur-sm hover:shadow-lg hover:shadow-primary/5 transition-all duration-300 group">
                        <CardHeader className="pb-3 flex justify-between items-center">
                            <CardTitle className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
                                Total Entries
                            </CardTitle>
                            <TrendingUp className="h-5 w-5 text-primary" />
                        </CardHeader>
                        <CardContent>
                            <div className="text-4xl font-bold text-foreground">
                                <CountUp end={totalEntries} />
                            </div>
                        </CardContent>
                    </Card>

                    <Card className="border-destructive/20 bg-card/50 backdrop-blur-sm hover:shadow-lg hover:shadow-destructive/10 transition-all duration-300 group">
                        <CardHeader className="pb-3 flex justify-between items-center">
                            <CardTitle className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
                                Blacklisted
                            </CardTitle>
                            <Shield className="h-5 w-5 text-destructive" />
                        </CardHeader>
                        <CardContent>
                            <div className="text-4xl font-bold text-destructive">
                                <CountUp end={blacklistedCount} />
                            </div>
                        </CardContent>
                    </Card>

                    <Card className="border-warning/20 bg-card/50 backdrop-blur-sm hover:shadow-lg hover:shadow-warning/10 transition-all duration-300 group">
                        <CardHeader className="pb-3 flex justify-between items-center">
                            <CardTitle className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
                                High Risk
                            </CardTitle>
                            <AlertTriangle className="h-5 w-5 text-warning" />
                        </CardHeader>
                        <CardContent>
                            <div className="text-4xl font-bold text-warning">
                                <CountUp end={highRiskCount} />
                            </div>
                        </CardContent>
                    </Card>

                    <Card className="border-border/50 bg-card/50 backdrop-blur-sm hover:shadow-lg hover:shadow-primary/5 transition-all duration-300 group">
                        <CardHeader className="pb-3 flex justify-between items-center">
                            <CardTitle className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
                                Malaysian Entities
                            </CardTitle>
                            <Globe className="h-5 w-5 text-accent" />
                        </CardHeader>
                        <CardContent>
                            <div className="text-4xl font-bold text-foreground">
                                <CountUp end={malaysianCount} />
                            </div>
                        </CardContent>
                    </Card>
                </div>

                <div className="mb-8 flex gap-4 items-center">
                    <Button
                        onClick={() => setShowMagicModal(true)}
                        className="h-14 px-6 gap-2 rounded-xl bg-gradient-to-r from-primary to-primary/90 hover:from-primary/90 hover:to-primary/80 shadow-lg shadow-primary/20 transition-all duration-200 hover:shadow-xl hover:shadow-primary/30 hover:scale-105"
                    >
                        <Sparkles className="h-5 w-5" />
                        <span className="font-semibold">Magic Search</span>
                    </Button>

                    <div className="relative flex-1">
                        {useMagicSearch && (
                            <div className="absolute -top-8 left-0 flex items-center gap-2 text-xs font-medium text-primary animate-in fade-in slide-in-from-bottom-2 duration-300">
                                <Sparkles className="h-3.5 w-3.5 animate-pulse" />
                                {aiEnabled ? 'AI Search Active' : 'Smart Search Active'}
                            </div>
                        )}
                        <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground h-5 w-5 pointer-events-none" />
                        {loadingMagicSearch && (
                            <div className="absolute right-4 top-1/2 -translate-y-1/2">
                                <div className="animate-spin rounded-full h-5 w-5 border-2 border-primary/30 border-t-primary" />
                            </div>
                        )}
                        <Input
                            type="text"
                            placeholder="Search by name, type, country, or ID..."
                            value={searchQuery}
                            onChange={handleSearchChange}
                            className="pl-12 h-14 rounded-xl bg-card/70 border border-border/40 focus-visible:ring-primary/30 text-base"
                        />
                    </div>

                    <div className="flex items-center gap-3 px-5 py-3.5 rounded-xl bg-card/70 border border-border/40 hover:border-border/60 transition-colors">
                        <div className="flex items-center gap-2.5">
                            <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center">
                                <Sparkles className={`h-4 w-4 transition-all duration-300 ${aiEnabled ? 'text-primary animate-pulse' : 'text-muted-foreground'}`} />
                            </div>
                            <div className="flex flex-col">
                                <span className="text-sm font-semibold text-foreground leading-none">AI Search</span>
                                <span className="text-xs text-muted-foreground mt-0.5">{aiEnabled ? 'Enabled' : 'Disabled'}</span>
                            </div>
                        </div>
                        <Switch
                            checked={aiEnabled}
                            onCheckedChange={setAiEnabled}
                            className="ml-1"
                        />
                    </div>

                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button
                                variant="outline"
                                className="h-14 px-6 gap-2 rounded-xl border-border/50 hover:bg-accent/10 hover:border-accent/50 bg-card/50 backdrop-blur-sm"
                            >
                                <Filter className="h-4 w-4" /> Filters
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-64 rounded-xl border-border/50 bg-card/95 backdrop-blur-xl">
                            <DropdownMenuLabel className="font-semibold">Filter Options</DropdownMenuLabel>
                            <DropdownMenuSeparator />

                            <div className="px-2 py-1.5">
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={clearFilters}
                                    className="w-full rounded-lg hover:bg-accent/10"
                                >
                                    Clear All Filters
                                </Button>
                            </div>

                            <DropdownMenuSeparator />

                            <div className="px-2 py-1.5">
                                <p className="text-xs font-semibold text-muted-foreground mb-2">Entity Type</p>
                                {["Individual", "Company", "Organization"].map((type) => (
                                    <DropdownMenuCheckboxItem
                                        key={type}
                                        checked={filterEntityType.includes(type)}
                                        onCheckedChange={() => toggleEntityType(type)}
                                        className="rounded-lg"
                                    >
                                        {type}
                                    </DropdownMenuCheckboxItem>
                                ))}
                            </div>

                            <DropdownMenuSeparator />

                            <div className="px-2 py-1.5">
                                <p className="text-xs font-semibold text-muted-foreground mb-2">Risk Level</p>
                                <DropdownMenuCheckboxItem
                                    checked={filterRiskLevel.includes("High")}
                                    onCheckedChange={() => toggleRiskLevel("High")}
                                    className="rounded-lg"
                                >
                                    High Risk Only
                                </DropdownMenuCheckboxItem>
                            </div>

                            <DropdownMenuSeparator />

                            <div className="px-2 py-1.5">
                                <p className="text-xs font-semibold text-muted-foreground mb-2">Blacklist Status</p>
                                <DropdownMenuCheckboxItem
                                    checked={filterBlacklisted === true}
                                    onCheckedChange={() => setFilterBlacklisted(filterBlacklisted === true ? null : true)}
                                    className="rounded-lg"
                                >
                                    Blacklisted Only
                                </DropdownMenuCheckboxItem>
                                <DropdownMenuCheckboxItem
                                    checked={filterBlacklisted === false}
                                    onCheckedChange={() => setFilterBlacklisted(filterBlacklisted === false ? null : false)}
                                    className="rounded-lg"
                                >
                                    Not Blacklisted
                                </DropdownMenuCheckboxItem>
                            </div>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>

                <WatchlistTable data={filteredData} onRowClick={handleRowClick} isAdmin={userIsAdmin} resetPageTrigger={resetPageTrigger} />
            </main>

            {selectedEntity && (
                <EntityDetailModal
                    entity={selectedEntity}
                    onClose={() => setSelectedEntity(null)}
                    allEntities={data}
                    onUpdate={refreshSelectedEntity}
                />
            )}

            <UploadModal
                open={showUploadModal}
                onClose={() => setShowUploadModal(false)}
                onSuccess={() => console.log("✅ Upload success: Firestore listener will auto-refresh.")}
            />
        </div>
    )
}

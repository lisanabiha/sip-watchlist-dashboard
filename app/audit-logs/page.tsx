"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { collection, query, orderBy, limit, getDocs } from "firebase/firestore"
import { db } from "@/lib/firebaseClient"
import { useAuth } from "@/lib/auth-context"
import { isAdmin } from "@/lib/auth-utils"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Loader2, ArrowLeft, ShieldAlert, Search, FileSpreadsheet, ChevronLeft, ChevronRight, Calendar } from "lucide-react"
import * as XLSX from "xlsx"

interface AuditLog {
    id: string
    action: string
    userEmail: string
    details: string
    timestamp: string
    ipAddress?: string
}

export default function AuditLogsPage() {
    const [logs, setLogs] = useState<AuditLog[]>([])
    const [loading, setLoading] = useState(true)

    // Filters & Pagination State
    const [search, setSearch] = useState("")
    const [dateRange, setDateRange] = useState("30d") // Default to 30 days
    const [currentPage, setCurrentPage] = useState(1)
    const itemsPerPage = 35

    const { user, isLoading: authLoading } = useAuth()
    const router = useRouter()

    useEffect(() => {
        if (authLoading) return

        if (!user || !isAdmin(user.email)) {
            router.push("/")
            return
        }

        const fetchLogs = async () => {
            try {
                // Fetch larger batch (1000) to allow client-side filtering effectively
                const q = query(collection(db, "audit_logs"), orderBy("timestamp", "desc"), limit(1000))
                const snapshot = await getDocs(q)
                const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as AuditLog))
                setLogs(data)
            } catch (err) {
                console.error("Error fetching logs:", err)
            } finally {
                setLoading(false)
            }
        }

        fetchLogs()
    }, [user, authLoading, router])

    // Reset to page 1 when filters change
    useEffect(() => {
        setCurrentPage(1)
    }, [search, dateRange])

    const handleExport = () => {
        const ws = XLSX.utils.json_to_sheet(filteredLogs)
        const wb = XLSX.utils.book_new()
        XLSX.utils.book_append_sheet(wb, ws, "Audit Trail")
        XLSX.writeFile(wb, `BPMB_Audit_Trail_${new Date().toISOString().slice(0, 10)}.xlsx`)
    }

    // --- FILTERING LOGIC ---
    const filteredLogs = logs.filter(log => {
        // 1. Search Filter
        const matchesSearch =
            log.userEmail.toLowerCase().includes(search.toLowerCase()) ||
            log.action.toLowerCase().includes(search.toLowerCase()) ||
            log.details.toLowerCase().includes(search.toLowerCase())

        if (!matchesSearch) return false

        // 2. Date Range Filter
        if (dateRange === "all") return true

        const logDate = new Date(log.timestamp)
        const cutoffDate = new Date()

        if (dateRange === "7d") {
            cutoffDate.setDate(cutoffDate.getDate() - 7)
        } else if (dateRange === "30d") {
            cutoffDate.setDate(cutoffDate.getDate() - 30)
        } else if (dateRange === "3m") {
            cutoffDate.setMonth(cutoffDate.getMonth() - 3)
        }

        return logDate >= cutoffDate
    })

    // --- PAGINATION LOGIC ---
    const totalItems = filteredLogs.length
    const totalPages = Math.ceil(totalItems / itemsPerPage)
    const startIndex = (currentPage - 1) * itemsPerPage
    const endIndex = startIndex + itemsPerPage
    const currentLogs = filteredLogs.slice(startIndex, endIndex)

    if (loading) return <div className="flex h-screen items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>

    return (
        <div className="min-h-screen bg-background p-8">
            <div className="mx-auto max-w-7xl space-y-6">

                {/* Header */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                        <Button variant="outline" size="icon" onClick={() => router.push("/")} className="rounded-xl">
                            <ArrowLeft className="h-4 w-4" />
                        </Button>
                        <div>
                            <h1 className="text-2xl font-bold flex items-center gap-2">
                                <ShieldAlert className="h-6 w-6 text-primary" />
                                System Audit Trail
                            </h1>
                            <p className="text-sm text-muted-foreground">Monitor user activities and system events.</p>
                        </div>
                    </div>
                    <Button onClick={handleExport} className="gap-2 rounded-xl">
                        <FileSpreadsheet className="h-4 w-4" /> Export Filtered Log
                    </Button>
                </div>

                {/* Controls Bar */}
                <div className="flex flex-col md:flex-row gap-4">
                    {/* Search */}
                    <div className="relative flex-1">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        <Input
                            placeholder="Search by user, action, or details..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            className="pl-9 bg-card rounded-xl border-border/50"
                        />
                    </div>

                    {/* Date Filter */}
                    <div className="w-full md:w-[200px]">
                        <Select value={dateRange} onValueChange={setDateRange}>
                            <SelectTrigger className="rounded-xl border-border/50 bg-card">
                                <div className="flex items-center gap-2">
                                    <Calendar className="h-4 w-4 text-muted-foreground" />
                                    <SelectValue placeholder="Date Range" />
                                </div>
                            </SelectTrigger>
                            <SelectContent className="rounded-xl border-border/50">
                                <SelectItem value="7d">Last 7 Days</SelectItem>
                                <SelectItem value="30d">Last 30 Days</SelectItem>
                                <SelectItem value="3m">Last 3 Months</SelectItem>
                                <SelectItem value="all">All Time</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                </div>

                {/* Main Table Card */}
                <Card className="border-border/50 bg-card/50 backdrop-blur rounded-xl overflow-hidden shadow-sm">
                    <CardHeader className="border-b border-border/50 pb-3 bg-muted/20">
                        <div className="flex items-center justify-between">
                            <CardTitle className="text-sm font-medium uppercase text-muted-foreground tracking-wider">
                                Activity Log
                            </CardTitle>
                            <span className="text-xs font-semibold text-muted-foreground">
                                Showing {startIndex + 1}-{Math.min(endIndex, totalItems)} of {totalItems} events
                            </span>
                        </div>
                    </CardHeader>
                    <CardContent className="p-0">
                        <Table>
                            <TableHeader>
                                <TableRow className="hover:bg-transparent border-border/50">
                                    <TableHead className="w-[200px] pl-6">Timestamp</TableHead>
                                    <TableHead className="w-[250px]">User</TableHead>
                                    <TableHead className="w-[150px]">Action</TableHead>
                                    <TableHead>Details</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {currentLogs.length === 0 ? (
                                    <TableRow>
                                        <TableCell colSpan={4} className="h-32 text-center text-muted-foreground">
                                            No logs found matching your filters.
                                        </TableCell>
                                    </TableRow>
                                ) : (
                                    currentLogs.map((log) => (
                                        <TableRow key={log.id} className="border-border/50 hover:bg-muted/30">
                                            <TableCell className="font-mono text-xs text-muted-foreground pl-6">
                                                {new Date(log.timestamp).toLocaleString("en-MY", {
                                                    day: "2-digit", month: "short", year: "numeric",
                                                    hour: "2-digit", minute: "2-digit"
                                                })}
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex flex-col">
                                                    <span className="font-medium text-sm text-foreground">{log.userEmail}</span>
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                <Badge variant="outline" className={`rounded-md font-normal ${log.action.includes("DELETE") ? "border-red-500/50 text-red-600 bg-red-500/10" :
                                                        log.action.includes("EXPORT") ? "border-blue-500/50 text-blue-600 bg-blue-500/10" :
                                                            log.action.includes("UPLOAD") ? "border-green-500/50 text-green-600 bg-green-500/10" :
                                                                "border-gray-500/50 text-gray-600 bg-gray-500/10"
                                                    }`}>
                                                    {log.action}
                                                </Badge>
                                            </TableCell>
                                            <TableCell className="text-sm text-muted-foreground max-w-md truncate" title={log.details}>
                                                {log.details}
                                            </TableCell>
                                        </TableRow>
                                    ))
                                )}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>

                {/* Pagination Footer */}
                {totalItems > 0 && (
                    <div className="flex items-center justify-between py-4">
                        <div className="text-sm text-muted-foreground">
                            Page {currentPage} of {totalPages}
                        </div>
                        <div className="flex items-center gap-2">
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                                disabled={currentPage === 1}
                                className="rounded-lg h-9 w-9 p-0"
                            >
                                <ChevronLeft className="h-4 w-4" />
                            </Button>
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                                disabled={currentPage === totalPages}
                                className="rounded-lg h-9 w-9 p-0"
                            >
                                <ChevronRight className="h-4 w-4" />
                            </Button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    )
}
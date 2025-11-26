"use client"

import type React from "react"
import { useState, useEffect } from "react"
import { ChevronLeft, ChevronRight, Eye, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { EntityDetailModal } from "@/components/entity-detail-modal"
import type { WatchlistEntry } from "@/lib/types"
import { getEntityType, getCountry, getReference, formatDateOnly, cleanDisplay } from "@/lib/data-formatters"
import { db } from "@/lib/firebaseClient"
import { doc, deleteDoc } from "firebase/firestore"
import { useToast } from "@/hooks/use-toast"

import { logAuditEvent } from "@/lib/audit-logger"
import { useAuth } from "@/lib/auth-context" 

interface WatchlistTableProps {
data: WatchlistEntry[]
onRowClick?: (entity: WatchlistEntry) => void
resetPageTrigger?: string
isAdmin?: boolean
}

export function WatchlistTable({ data, onRowClick, resetPageTrigger, isAdmin = false }: WatchlistTableProps) {
const { user } = useAuth()
const [currentPage, setCurrentPage] = useState(1)
const [selectedEntity, setSelectedEntity] = useState<WatchlistEntry | null>(null)
const itemsPerPage = 10
const { toast } = useToast()

const totalPages = Math.ceil(data.length / itemsPerPage)
const startIndex = (currentPage - 1) * itemsPerPage
const endIndex = startIndex + itemsPerPage
const currentData = data.slice(startIndex, endIndex)

// Reset to first page on new search or trigger
useEffect(() => {
    setCurrentPage(1)
}, [resetPageTrigger])

// Jump to first page automatically when search happens
useEffect(() => {
    if (data.length < startIndex) setCurrentPage(1)
}, [data])

const getHighRiskBadge = (highRisk: boolean) =>
    highRisk ? (
        <Badge className="bg-warning text-warning-foreground hover:bg-warning/90 font-semibold px-3 py-1 rounded-lg">
            Yes
        </Badge>
    ) : (
        <Badge variant="secondary" className="font-medium px-3 py-1 rounded-lg">
            No
        </Badge>
    )

const getBlacklistBadge = (blacklisted: boolean) =>
    blacklisted ? (
        <Badge className="bg-destructive text-white hover:bg-destructive/90 font-semibold px-3 py-1 rounded-lg">
            Yes
        </Badge>
    ) : (
        <Badge variant="secondary" className="font-medium px-3 py-1 rounded-lg">
            No
        </Badge>
    )

const handleDelete = async (e: React.MouseEvent, entity: WatchlistEntry) => {
    e.stopPropagation()

    if (!isAdmin) {
        toast({
            title: "Access Denied",
            description: "Only administrators can delete entries.",
            variant: "destructive",
        })
        return
    }

    if (!confirm(`Are you sure you want to delete "${entity.entityName}"?`)) return

    try {
        await deleteDoc(doc(db, "negative_listings", entity.id))
        if (user) {
            await logAuditEvent({
                userId: user.uid,
                userEmail: user.email || "Unknown",
                action: "DELETE_ENTITY",
                entityId: entity.id,
                entityName: entity.entityName,
                details: `Permanently deleted entity: ${entity.entityName} (${entity.identificationNumber})`
            })
        }
        toast({
            title: "Entry Deleted",
            description: `${entity.entityName} has been removed from the watchlist.`,
        })
    } catch (error) {
        console.error("Delete error:", error)
        toast({
            title: "Delete Failed",
            description: "Failed to delete entry. Please try again.",
            variant: "destructive",
        })
    }
}

return (
    <>
        <div className="rounded-xl border border-border/50 bg-card/50 backdrop-blur-sm overflow-hidden shadow-lg">
            <Table>
                {/* --- HEADER --- */}
                <TableHeader>
                    <TableRow className="border-b border-border/50 bg-muted/30 hover:bg-muted/30">
                        <TableHead className="w-[60px] font-semibold text-foreground">No.</TableHead>
                        <TableHead className="font-semibold text-foreground">Entity Name</TableHead>
                        <TableHead className="font-semibold text-foreground">Entity Type</TableHead>
                        <TableHead className="font-semibold text-foreground">Country</TableHead>
                        <TableHead className="font-semibold text-foreground">ID Number</TableHead>
                        <TableHead className="font-semibold text-foreground">Reference</TableHead>
                        <TableHead className="font-semibold text-foreground">High Risk</TableHead>
                        <TableHead className="font-semibold text-foreground">Blacklisted</TableHead>
                        <TableHead className="font-semibold text-foreground">Date Added</TableHead>
                        <TableHead
                            className={
                                isAdmin ? "w-[120px] font-semibold text-foreground" : "w-[90px] font-semibold text-foreground"
                            }
                        >
                            Actions
                        </TableHead>
                    </TableRow>
                </TableHeader>

                {/* --- BODY --- */}
                <TableBody>
                    {currentData.length === 0 ? (
                        <TableRow>
                            <TableCell colSpan={10} className="text-center py-12 text-muted-foreground">
                                No entries found
                            </TableCell>
                        </TableRow>
                    ) : (
                        currentData.map((entry, index) => (
                            <TableRow
                                key={entry.id}
                                onClick={() => onRowClick && onRowClick(entry)}
                                className="border-b border-border/30 hover:bg-muted/30 transition-colors cursor-pointer"
                            >
                                <TableCell className="font-semibold text-muted-foreground text-center">
                                    {startIndex + index + 1}
                                </TableCell>
                                <TableCell className="font-semibold text-foreground">{cleanDisplay(entry.entityName)}</TableCell>
                                <TableCell className="text-muted-foreground">{cleanDisplay(getEntityType(entry))}</TableCell>
                                <TableCell className="text-muted-foreground">{cleanDisplay(getCountry(entry))}</TableCell>
                                <TableCell className="font-mono text-sm text-muted-foreground text-center">
                                    {cleanDisplay(entry.identificationNumber)}
                                </TableCell>
                                <TableCell className="text-muted-foreground">{cleanDisplay(getReference(entry))}</TableCell>
                                <TableCell>{getHighRiskBadge(entry.highRisk)}</TableCell>
                                <TableCell>{getBlacklistBadge(entry.blacklisted)}</TableCell>
                                <TableCell className="text-muted-foreground">{formatDateOnly(entry.dateAdded)}</TableCell>
                                <TableCell>
                                    <div className="flex items-center gap-1">
                                        <Button
                                            variant="ghost"
                                            size="icon"
                                            onClick={(e) => {
                                                e.stopPropagation()
                                                onRowClick && onRowClick(entry)
                                            }}
                                            className="h-9 w-9 rounded-lg hover:bg-primary/10 hover:text-primary transition-all duration-200"
                                        >
                                            <Eye className="h-4 w-4" />
                                        </Button>

                                        {isAdmin && (
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                onClick={(e) => handleDelete(e, entry)}
                                                className="h-9 w-9 rounded-lg hover:bg-destructive/10 hover:text-destructive transition-all duration-200"
                                            >
                                                <Trash2 className="h-4 w-4" />
                                            </Button>
                                        )}
                                    </div>
                                </TableCell>
                            </TableRow>
                        ))
                    )}
                </TableBody>
            </Table>

            {/* --- PAGINATION --- */}
            {data.length > 0 && (
                <div className="flex items-center justify-between border-t border-border/50 bg-muted/20 px-8 py-5">
                    <div className="text-sm text-muted-foreground font-medium">
                        Showing <span className="text-foreground font-semibold">{startIndex + 1}</span> to{" "}
                        <span className="text-foreground font-semibold">{Math.min(endIndex, data.length)}</span> of{" "}
                        <span className="text-foreground font-semibold">{data.length}</span> entries
                    </div>

                    <div className="flex items-center gap-3">
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setCurrentPage(1)}
                            disabled={currentPage === 1}
                            className="rounded-lg"
                        >
                            « First
                        </Button>

                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
                            disabled={currentPage === 1}
                            className="rounded-lg"
                        >
                            <ChevronLeft className="h-4 w-4 mr-1" />
                            Previous
                        </Button>

                        <div className="text-sm font-semibold px-3">
                            Page <span className="text-primary">{currentPage}</span> of {totalPages}
                        </div>

                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
                            disabled={currentPage === totalPages}
                            className="rounded-lg"
                        >
                            Next
                            <ChevronRight className="h-4 w-4 ml-1" />
                        </Button>

                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setCurrentPage(totalPages)}
                            disabled={currentPage === totalPages}
                            className="rounded-lg"
                        >
                            Last »
                        </Button>
                    </div>
                </div>
            )}
        </div>

        {/* --- ENTITY MODAL --- */}
        {selectedEntity && <EntityDetailModal entity={selectedEntity} onClose={() => setSelectedEntity(null)} />}
    </>
)
}

import type { WatchlistEntry } from "@/lib/types"

export function getEntityType(entry: Partial<WatchlistEntry>): string {
    if (!entry) return "—"
    return entry.entityType?.trim() || "—"
}

export function getCountry(entry: Partial<WatchlistEntry>): string {
    if (!entry) return "—"
    return entry.country?.trim() || "—"
}

export function getReference(entry: Partial<WatchlistEntry>): string {
    if (!entry) return "—"

    const src = entry.source?.toUpperCase() || ""

    if (entry.reference) return entry.reference
    if (src.includes("LHDN")) return "LHDN"
    if (src.includes("PDRM")) return "PDRM"
    if (src.includes("MACC")) return "MACC"

    return "—"
}

export function formatDate(dateString: string): string {
    if (!dateString) return "—"
    try {
        const date = new Date(dateString)
        return date.toLocaleDateString("en-MY", {
            year: "numeric",
            month: "short",
            day: "numeric",
        })
    } catch {
        return dateString
    }
}

export function formatDateOnly(dateString: string): string {
    if (!dateString) return "—"
    try {
        if (dateString.includes("T")) return dateString.split("T")[0]
        const date = new Date(dateString)
        if (isNaN(date.getTime())) return "—"
        const y = date.getFullYear()
        const m = String(date.getMonth() + 1).padStart(2, "0")
        const d = String(date.getDate()).padStart(2, "0")
        return `${y}-${m}-${d}`
    } catch {
        return "—"
    }
}

export function isMalaysianEntity(entity: WatchlistEntry): boolean {
    const country = entity.country?.toLowerCase() || ""
    const idNumber = entity.identificationNumber || ""
    return country.includes("malaysia") || /^\d{6}-\d{2}-\d{4}$/.test(idNumber)
}

export function cleanDisplay(value?: string | null): string {
    if (!value || value.trim() === "") return "—"
    return value.trim()
}

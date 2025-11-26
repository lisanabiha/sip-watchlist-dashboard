import * as XLSX from "xlsx";
import { formatDateOnly, getReference } from "@/lib/data-formatters";
import type { WatchlistEntry } from "@/lib/types";

// Helper: Corporate File Name Generator
export const getCorporateFileName = (prefix: string, entityName?: string) => {
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10).replace(/-/g, ""); // YYYYMMDD
    const timeStr = now.toTimeString().slice(0, 5).replace(/:/g, ""); // HHMM

    // Clean entity name to remove special chars
    const safeName = entityName ? `_${entityName.replace(/[^a-zA-Z0-9]/g, "")}` : "";

    return `BPMB_${prefix}${safeName}_${dateStr}_${timeStr}.xlsx`;
};

// Helper: Auto-fit Columns
const autoFitColumns = (json: any[], header: string[]) => {
    const objectMaxLength: number[] = [];
    header.forEach((col, i) => { objectMaxLength[i] = col.length; });
    json.forEach((row) => {
        Object.values(row).forEach((value: any, i) => {
            const len = value ? String(value).length : 0;
            if (len > objectMaxLength[i]) objectMaxLength[i] = len;
        });
    });
    return objectMaxLength.map((w) => ({ wch: w + 5 })); // +5 Padding
};

export const exportToExcel = (data: WatchlistEntry[], filename: string, userEmail: string) => {
    // 1. Prepare Data
    const rowData = data.map((e, index) => ({
        no: index + 1,
        name: e.entityName,
        ref: getReference(e),
        country: e.country || "—",
        id: e.identificationNumber || "—",
        risk: e.highRisk ? "YES" : "No",
        black: e.blacklisted ? "YES" : "No",
        date: formatDateOnly(e.dateAdded),
        src: e.source || "Manual"
    }));

    const headers = ["#", "Entity Name", "Reference", "Country", "ID Number", "High Risk", "Blacklisted", "Date Added", "Source"];

    // 2. Create Sheet
    const worksheet = XLSX.utils.json_to_sheet(rowData);

    // 3. Add Corporate Headers
    XLSX.utils.sheet_add_aoa(worksheet, [headers], { origin: "A5" });
    XLSX.utils.sheet_add_aoa(worksheet, [["BPMB NEGATIVE LISTINGS DATABASE"]], { origin: "A1" });
    XLSX.utils.sheet_add_aoa(worksheet, [[`Generated on: ${new Date().toLocaleString()}`]], { origin: "A2" });
    XLSX.utils.sheet_add_aoa(worksheet, [[`Exported by: ${userEmail}`]], { origin: "A3" });

    // 4. Apply Autofit
    const wscols = autoFitColumns(rowData, headers);
    worksheet["!cols"] = wscols;

    // 5. Create Workbook and Download
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Negative Listings");

    // This triggers the browser download directly
    XLSX.writeFile(workbook, filename);
};
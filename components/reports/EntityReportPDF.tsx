/* eslint-disable jsx-a11y/alt-text */
"use client"
import React from "react"
import { Page, Text, View, Document, StyleSheet, Image, Font } from "@react-pdf/renderer"
import type { WatchlistEntry } from "@/lib/types"
import { formatDateOnly, getReference } from "@/lib/data-formatters"

// Ensure fonts are loaded
Font.register({
    family: 'Helvetica',
    fonts: [
        { src: 'https://fonts.gstatic.com/s/helveticaneue/v70/1Ptsg8zYS_SKggPNyC0IT4ttDfA.ttf' },
        { src: 'https://fonts.gstatic.com/s/helveticaneue/v70/1Ptsg8zYS_SKggPNyC0IT4ttDfA.ttf', fontWeight: 'bold' }
    ]
});

const styles = StyleSheet.create({
    page: { padding: 40, fontSize: 10, fontFamily: "Helvetica", color: "#222" },
    headerContainer: { flexDirection: "row", justifyContent: "space-between", marginBottom: 20 },
    logo: { width: 120, height: 40, objectFit: "contain" }, // Fixed height to prevent layout shift

    headerRight: { alignItems: "flex-end", justifyContent: "center" },
    confidential: { fontSize: 9, color: '#D11A2A', fontWeight: 'bold', textTransform: 'uppercase' },
    timestamp: { fontSize: 9, color: '#555', marginTop: 4 },

    titleContainer: { marginTop: 10, marginBottom: 15, borderBottomWidth: 2, borderBottomColor: '#D11A2A', paddingBottom: 10 },
    docTitle: { fontSize: 20, fontWeight: "bold", color: "#000", textTransform: "uppercase" },
    docSub: { fontSize: 10, color: "#666", marginTop: 4 },

    // Content Sections
    section: { marginTop: 15, marginBottom: 5 },
    sectionTitle: { fontSize: 11, fontWeight: "bold", color: "#D11A2A", marginBottom: 8, textTransform: "uppercase", borderBottomWidth: 1, borderBottomColor: "#eee", paddingBottom: 2 },

    // Rows
    row: { flexDirection: "row", marginBottom: 6, borderBottomWidth: 0.5, borderBottomColor: "#f5f5f5", paddingBottom: 4 },
    label: { width: "30%", fontWeight: "bold", color: "#555", fontSize: 9 },
    value: { width: "70%", color: "#000", fontSize: 10 },

    // Badges
    badgeHigh: { color: "#D11A2A", fontWeight: "bold" },
    badgeNormal: { color: "#2E7D32" },

    footer: { position: "absolute", bottom: 30, left: 40, right: 40, textAlign: "center", fontSize: 8, color: "#aaa", borderTopWidth: 1, borderTopColor: "#eee", paddingTop: 10 },
    disclaimer: { fontSize: 8, fontStyle: "italic", color: "#666", marginTop: 40, padding: 10, backgroundColor: "#f9f9f9", borderRadius: 4 }
});

interface ReportProps {
    entity: WatchlistEntry;
    exportedBy: string;
}

export const EntityReportPDF = ({ entity, exportedBy }: ReportProps) => {
    // Standard Official Report Time Format (e.g., 25 Nov 2025, 8:48 PM)
    const reportTime = new Date().toLocaleString("en-GB", {
        day: "2-digit", month: "short", year: "numeric",
        hour: "2-digit", minute: "2-digit", hour12: true
    });

    return (
        <Document>
            <Page size="A4" style={styles.page}>

                {/* HEADER */}
                <View style={styles.headerContainer}>
                    <Image src="/bpmb-logo.png" style={styles.logo} />
                    <View style={styles.headerRight}>
                        <Text style={styles.confidential}>STRICTLY CONFIDENTIAL</Text>
                        <Text style={styles.timestamp}>Generated: {reportTime}</Text>
                    </View>
                </View>

                {/* TITLE */}
                <View style={styles.titleContainer}>
                    <Text style={styles.docTitle}>Negative Listing Report</Text>
                    <Text style={styles.docSub}>Generated from BPMB Watchlist Dashboard</Text>
                </View>

                {/* SECTION 1: DETAILS (If this was blank before, it should show now) */}
                <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Entity Profile</Text>

                    <View style={styles.row}>
                        <Text style={styles.label}>Entity Name:</Text>
                        <Text style={styles.value}>{entity?.entityName || "N/A"}</Text>
                    </View>
                    <View style={styles.row}>
                        <Text style={styles.label}>Reference:</Text>
                        <Text style={styles.value}>{getReference(entity) || "N/A"}</Text>
                    </View>
                    <View style={styles.row}>
                        <Text style={styles.label}>ID Number:</Text>
                        <Text style={styles.value}>{entity?.identificationNumber || "N/A"}</Text>
                    </View>
                    <View style={styles.row}>
                        <Text style={styles.label}>Country:</Text>
                        <Text style={styles.value}>{entity?.country || "Unknown"}</Text>
                    </View>
                    <View style={styles.row}>
                        <Text style={styles.label}>Entity Type:</Text>
                        <Text style={styles.value}>{entity?.entityType || "Unknown"}</Text>
                    </View>
                </View>

                {/* SECTION 2: RISK */}
                <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Risk Assessment</Text>

                    <View style={styles.row}>
                        <Text style={styles.label}>High Risk:</Text>
                        <Text style={[styles.value, entity?.highRisk ? styles.badgeHigh : styles.badgeNormal]}>
                            {entity?.highRisk ? "YES - HIGH RISK" : "No - Standard"}
                        </Text>
                    </View>
                    <View style={styles.row}>
                        <Text style={styles.label}>Blacklisted:</Text>
                        <Text style={[styles.value, entity?.blacklisted ? styles.badgeHigh : styles.badgeNormal]}>
                            {entity?.blacklisted ? "YES - BLACKLISTED" : "No"}
                        </Text>
                    </View>
                    <View style={styles.row}>
                        <Text style={styles.label}>Date Added:</Text>
                        <Text style={styles.value}>{formatDateOnly(entity?.dateAdded)}</Text>
                    </View>
                </View>

                {/* SECTION 3: META */}
                <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Administrative Info</Text>
                    <View style={styles.row}>
                        <Text style={styles.label}>Exported By:</Text>
                        <Text style={styles.value}>{exportedBy}</Text>
                    </View>
                    <View style={styles.row}>
                        <Text style={styles.label}>System Source:</Text>
                        <Text style={styles.value}>BPMB Watchlist Database</Text>
                    </View>
                </View>

                {/* DISCLAIMER */}
                <Text style={styles.disclaimer}>
                    Disclaimer: This report is generated automatically based on available data.
                    Please verify with Group Compliance before taking any adverse action.
                </Text>

                {/* FOOTER */}
                <View style={styles.footer}>
                    <Text>Bank Pembangunan Malaysia Berhad • Internal Use Only</Text>
                    <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
                </View>

            </Page>
        </Document>
    );
}
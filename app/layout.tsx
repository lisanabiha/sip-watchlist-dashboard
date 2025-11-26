import type React from "react"
import type { Metadata, Viewport } from "next"
import { Geist, Geist_Mono } from "next/font/google"
import "./globals.css"
import { AuthProvider } from "@/lib/auth-context"
import LayoutClient from "@/components/LayoutClient"
import { AppThemeProvider } from "@/components/theme-provider"

const geistSans = Geist({
    variable: "--font-geist-sans",
    subsets: ["latin"],
})

const geistMono = Geist_Mono({
    variable: "--font-geist-mono",
    subsets: ["latin"],
})

export const metadata: Metadata = {
    title: {
        default: "BPMB Watchlist Dashboard",
        template: "%s | BPMB Watchlist",
    },
    description:
        "Enterprise Compliance Monitoring System - Bank Pembangunan Malaysia Berhad. Real-time watchlist management, AI-powered insights, and comprehensive entity tracking.",
    keywords: ["compliance", "watchlist", "BPMB", "entity monitoring", "risk management", "sanctions screening"],
    authors: [{ name: "Bank Pembangunan Malaysia Berhad" }],
    creator: "BPMB IT Department",
    publisher: "Bank Pembangunan Malaysia Berhad",
    robots: {
        index: false, // Internal tool - don't index
        follow: false,
    },
    openGraph: {
        type: "website",
        locale: "en_MY",
        title: "Watchlist Dashboard",
        description: "Enterprise Compliance Monitoring System",
        siteName: "Watchlist",
    },
    generator: "v0.app",
}

export const viewport: Viewport = {
    width: "device-width",
    initialScale: 1,
    maximumScale: 1,
}

export default function RootLayout({
    children,
}: {
    children: React.ReactNode
}) {
    return (
        <html
            lang="en"
            suppressHydrationWarning
            className={`${geistSans.variable} ${geistMono.variable}`}
        >
            <body className="antialiased">
                <AppThemeProvider>
                    <AuthProvider>
                        <LayoutClient>{children}</LayoutClient>
                    </AuthProvider>
                </AppThemeProvider>
            </body>
        </html>
    )
}

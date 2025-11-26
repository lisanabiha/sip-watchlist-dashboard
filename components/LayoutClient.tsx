"use client"

import type React from "react"

import { useAuth } from "@/lib/auth-context"
import { Footer } from "@/components/footer"
import { Toaster } from "@/components/ui/toaster"

export default function LayoutClient({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth()

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    )
  }

  return (
    <>
      {children}
      {user && <Footer />}
      <Toaster />
    </>
  )
}

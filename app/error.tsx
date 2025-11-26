"use client"

import { useEffect } from "react"
import { Button } from "@/components/ui/button"
import { AlertTriangle } from "lucide-react"

/**
 * Global Error Boundary
 * Catches and displays errors that occur during rendering
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    // Log error to monitoring service in production
    console.error("Application error:", error)
  }, [error])

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="text-center">
        <div className="mb-6 flex justify-center">
          <AlertTriangle className="h-24 w-24 text-destructive" />
        </div>
        <h1 className="mb-2 text-4xl font-bold">Something went wrong</h1>
        <h2 className="mb-4 text-xl text-muted-foreground">An unexpected error occurred</h2>
        <p className="mb-8 text-sm text-muted-foreground">
          {error.message || "Please try again or contact support if the problem persists."}
        </p>
        <div className="flex gap-4 justify-center">
          <Button onClick={reset}>Try Again</Button>
          <Button variant="outline" onClick={() => (window.location.href = "/")}>
            Go to Dashboard
          </Button>
        </div>
      </div>
    </div>
  )
}

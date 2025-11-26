"use client"

import { useParams } from "next/navigation"
import { useEffect, useState } from "react"
import { getEntityById } from "@/lib/firestore"
import { EntityDetailModal } from "@/components/entity-detail-modal"

export default function EntityDetailPage() {
  const { id } = useParams()
  const [entity, setEntity] = useState(null)

  useEffect(() => {
    async function fetchEntity() {
      const result = await getEntityById(id as string)
      setEntity(result)
    }
    fetchEntity()
  }, [id])

  if (!entity) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-muted-foreground animate-pulse">Loading entity data...</p>
      </div>
    )
  }

  return (
    <div className="p-10">
      <EntityDetailModal entity={entity} onClose={() => window.history.back()} />
    </div>
  )
}

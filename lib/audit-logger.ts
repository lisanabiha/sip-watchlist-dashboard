import { db } from "./firebaseClient"
import { collection, addDoc } from "firebase/firestore"

export interface AuditLog {
  userId: string
  userEmail: string
  action: string
  entityId?: string
  entityName?: string
  details?: string
  timestamp: string
  ipAddress?: string
  userAgent?: string
}

/**
 * Logs user actions to Firestore for audit trail
 * @param log - Audit log data (timestamp and userAgent added automatically)
 */
export async function logAuditEvent(log: Omit<AuditLog, "timestamp" | "userAgent">) {
  try {
    const auditLog: AuditLog = {
      ...log,
      timestamp: new Date().toISOString(),
      userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "Unknown",
    }

    await addDoc(collection(db, "audit_logs"), auditLog)
  } catch (error) {
    console.error("Failed to log audit event:", error)
  }
}

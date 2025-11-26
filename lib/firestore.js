/**
 * Firebase Firestore Database Operations
 */

import { db } from "./firebaseClient"
import { collection, getDocs, doc, getDoc } from "firebase/firestore"

function normalizeEntityData(raw) {
  const isTrue = (val) => {
    if (typeof val === "boolean") return val
    if (typeof val === "string") return ["yes", "true", "1"].includes(val.trim().toLowerCase())
    return false
  }

  // --- ID / Country logic ---
  const parseIdInfo = (idInfo) => {
    if (!idInfo) return { idNumber: "Unknown", country: "Unknown" }
    const value = idInfo.trim()

    if (value.includes("/")) {
      const [left, right] = value.split("/").map((p) => p.trim())
      const icPattern = /^\d{6}-\d{2}-\d{4}$/
      const country =
        icPattern.test(right) || icPattern.test(left)
          ? "Malaysia"
          : /^[A-Z]\d{6,9}$/.test(right)
          ? "Unknown"
          : right.toUpperCase()

      return { idNumber: left || "Unknown", country }
    }

    if (/^\d{6}-\d{2}-\d{4}$/.test(value)) return { idNumber: value, country: "Malaysia" }
    if (/^[A-Z]\d{6,9}$/.test(value)) return { idNumber: value, country: "Unknown" }
    if (/^\d{5,}-?\d{0,}-?\d{0,}$/.test(value)) return { idNumber: value, country: "Malaysia" }

    return { idNumber: value, country: "Unknown" }
  }

  const { idNumber, country } = parseIdInfo(raw.id_info)

  const cleanedName = (raw.name || "")
    .toUpperCase()
    .replace(/$$.*?$$/g, "")
    .replace(/[^\w\s.&-]/g, "")
    .trim()

  const companyKeywords = [
    "SDN","BHD","BERHAD","PLT","LTD","LIMITED","CORP","CORPORATION",
    "HOLDINGS","HOLDING","BANK","AGENCY","GROUP","ENTERPRISE","SERVICES",
    "COMPANY","CO","INC","INSTITUTE","FOUNDATION","UNIVERSITY","MINISTRY",
    "DEPARTMENT","BOARD","COUNCIL","INVESTMENTS","CAPITAL","GLOBAL",
    "ASSET","FUND","FINANCE","TRUST",
  ]

  const hasCompanyKeyword = companyKeywords.some((w) => cleanedName.includes(w))
  const isOneWordAllCaps = /^[A-Z0-9&.-]+$/.test(cleanedName) && cleanedName.split(/\s+/).length === 1
  const looksLikePerson = /^[A-Z][a-z]+(\s[A-Z][a-z]+){0,3}$/.test(raw.name?.trim() || "")

  let entityType = "Unknown"
  if (hasCompanyKeyword || isOneWordAllCaps) entityType = "Company"
  else if (looksLikePerson) entityType = "Individual"
  else entityType = "Individual"

  return {
    id: raw.id || "",
    entityName: raw.name?.trim() || "Unknown",
    entityType,

    // Always prioritise Firestore-updated country
    country: raw.country || country,

    identificationNumber: idNumber,
    reference: raw.reference?.trim() || "Unknown",

    // Prefer Firestore booleans instead of old raw.high_risk
    highRisk: raw.highRisk ?? isTrue(raw.high_risk),
    blacklisted: raw.blacklisted ?? isTrue(raw.blacklist),

    dateAdded: raw.dateAdded || "Unknown",
    lastUpdated: raw.lastUpdated || null,

    // Needed so table & modal share the same notes
    notes: raw.notes || "",

    source: raw.source || "Unknown",
  }
}

// Fetch all entities
export async function getEntities() {
  const querySnapshot = await getDocs(collection(db, "negative_listings"))
  const data = querySnapshot.docs.map((doc) => normalizeEntityData({ id: doc.id, ...doc.data() }))
  console.log("Fetched entities:", data)
  return data
}

// Fetch single entity by ID
export async function getEntityById(id) {
  const docRef = doc(db, "negative_listings", id)
  const docSnap = await getDoc(docRef)
  if (!docSnap.exists()) return null
  return normalizeEntityData({ id: docSnap.id, ...docSnap.data() })
}

export { normalizeEntityData }

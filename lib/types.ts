export interface WatchlistEntry {
  id: string
  entityName: string
  entityType?: string
  country?: string
  identificationNumber: string
  reference?: string
  highRisk: boolean
  blacklisted: boolean
  dateAdded: string
  source?: string
  notes?: string
  lastUpdated?: string
  uploadedBy?: string
}

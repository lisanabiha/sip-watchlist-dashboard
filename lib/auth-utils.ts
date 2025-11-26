export const ADMIN_EMAIL = "rpabot01@bpmb.com.my"

export function isAdmin(userEmail: string | null | undefined): boolean {
  return userEmail === ADMIN_EMAIL
}

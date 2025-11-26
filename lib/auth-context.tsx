"use client"

import { createContext, useContext, useState, useEffect, type ReactNode } from "react"
import {
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  type User,
} from "firebase/auth"
import { auth } from "./firebaseClient"
import { useToast } from "@/hooks/use-toast"
import { useRouter } from "next/navigation"
import { logAuditEvent } from "./audit-logger"

interface AuthContextType {
  user: User | null
  login: (email: string, password: string) => Promise<boolean>
  signup: (email: string, password: string) => Promise<boolean>
  logout: () => void
  resetPassword: (email: string) => Promise<boolean>
  isLoading: boolean
  idleTime: number
  lastLogin: string
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [idleTime, setIdleTime] = useState(0)
  const [lastLogin, setLastLogin] = useState<string>("")
  const { toast } = useToast()
  const router = useRouter()

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser)
      setIsLoading(false)

      if (firebaseUser) {
        const loginTime = localStorage.getItem("lastLoginTime")
        if (loginTime) {
          setLastLogin(new Date(loginTime).toLocaleString())
        } else {
          const now = new Date().toISOString()
          localStorage.setItem("lastLoginTime", now)
          setLastLogin(new Date(now).toLocaleString())
        }
      }
    })
    return () => unsubscribe()
  }, [])

  useEffect(() => {
    if (!user) return

    let idleTimer: NodeJS.Timeout
    let idleCounter = 0

    const resetIdleTimer = () => {
      idleCounter = 0
      setIdleTime(0)
    }

    const checkIdle = () => {
      idleCounter++
      setIdleTime(idleCounter)

      if (idleCounter === 1500) {
        toast({
          title: "Session Warning",
          description: "You will be logged out in 5 minutes due to inactivity.",
          variant: "default",
        })
      }

      if (idleCounter >= 1800) {
        toast({
          title: "Session Expired",
          description: "You've been logged out due to inactivity.",
          variant: "destructive",
        })
        logout()
        router.push("/login")
      }
    }

    const events = ["mousedown", "keydown", "scroll", "touchstart"]
    events.forEach((event) => {
      document.addEventListener(event, resetIdleTimer)
    })

    idleTimer = setInterval(checkIdle, 1000)

    return () => {
      clearInterval(idleTimer)
      events.forEach((event) => {
        document.removeEventListener(event, resetIdleTimer)
      })
    }
  }, [user, toast, router])

  const login = async (email: string, password: string): Promise<boolean> => {
    try {
        // Clear any leftover Firebase sessions before attempting login
        await signOut(auth)

        const userCredential = await signInWithEmailAndPassword(auth, email, password)
        const now = new Date().toISOString()
        localStorage.setItem("lastLoginTime", now)
        setLastLogin(new Date(now).toLocaleString())

        await logAuditEvent({
            userId: userCredential.user.uid,
            userEmail: email,
            action: "LOGIN",
            details: "User logged in successfully",
        })

        return true
    } catch (error: any) {
        console.error("Login error:", error)

        // Handle Firebase invalid-credential
        if (error.code === "auth/invalid-credential") {
            console.warn("Invalid credential detected. Clearing stale session...")

            // Force clear invalid session tokens
            await signOut(auth)
            localStorage.removeItem("firebase:authUser")

            toast?.({
                title: "Invalid Credentials",
                description: "Your previous login attempt failed. Please try again.",
                variant: "destructive",
            })
        }

        return false
    }
  }

  const signup = async (email: string, password: string): Promise<boolean> => {
    try {
      const userCredential = await createUserWithEmailAndPassword(auth, email, password)

      await logAuditEvent({
        userId: userCredential.user.uid,
        userEmail: email,
        action: "SIGNUP",
        details: "New user account created",
      })

      return true
    } catch (error: any) {
      console.error("Signup error:", error)

      if (error.code === "auth/email-already-in-use") {
        throw new Error("This email is already registered. Please login instead.")
      } else if (error.code === "auth/invalid-email") {
        throw new Error("Invalid email address format.")
      } else if (error.code === "auth/weak-password") {
        throw new Error("Password is too weak. Please use a stronger password.")
      } else {
        throw new Error("Failed to create account. Please try again.")
      }
      return false
    }
  }

  const logout = async (): Promise<void> => {
    try {
      if (user) {
        await logAuditEvent({
          userId: user.uid,
          userEmail: user.email || "Unknown",
          action: "LOGOUT",
          details: "User logged out",
        })
      }

      await signOut(auth)
      localStorage.removeItem("lastLoginTime")
      setIdleTime(0)
    } catch (error) {
      console.error("Logout error:", error)
    }
  }

  const resetPassword = async (email: string): Promise<boolean> => {
    try {
      await sendPasswordResetEmail(auth, email)
      return true
    } catch (error) {
      console.error("Password reset error:", error)
      return false
    }
  }

  return (
    <AuthContext.Provider value={{ user, login, signup, logout, resetPassword, isLoading, idleTime, lastLogin }}>
      {isLoading ? (
        <div className="min-h-screen flex items-center justify-center">
          <p className="text-lg font-semibold animate-pulse">Checking access...</p>
        </div>
      ) : (
        children
      )}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error("useAuth must be used within an AuthProvider")
  return context
}

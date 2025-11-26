"use client"

import type React from "react"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { ArrowLeft, User, Lock, Clock, Upload, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useAuth } from "@/lib/auth-context"
import { useToast } from "@/hooks/use-toast"
import { storage } from "@/lib/firebaseClient"
import { ref, uploadBytes, getDownloadURL } from "firebase/storage"
import { sendPasswordResetEmail } from "firebase/auth"
import { auth } from "@/lib/firebaseClient"

export default function SettingsPage() {
    const router = useRouter()
    const { user, isLoading: authLoading, logout, idleTime, lastLogin } = useAuth()
    const { toast } = useToast()
    const [profilePicture, setProfilePicture] = useState<string | null>(null)
    const [uploading, setUploading] = useState(false)

    useEffect(() => {
        if (authLoading) return
        if (!user) {
            router.push("/login")
        } else if (user.photoURL) {
            setProfilePicture(user.photoURL)
        }
    }, [user, authLoading, router])

    const handleResetPassword = async () => {
        if (!user?.email) return

        try {
            await sendPasswordResetEmail(auth, user.email)
            toast({
                title: "Password Reset Email Sent",
                description: "Check your email for instructions to reset your password.",
            })
        } catch (error: any) {
            toast({
                title: "Error",
                description: error.message || "Failed to send password reset email.",
                variant: "destructive",
            })
        }
    }

    const handleProfilePictureUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        if (!file || !user) return

        setUploading(true)

        try {
            const storageRef = ref(storage, `profile_pictures/${user.uid}`)
            await uploadBytes(storageRef, file)
            const downloadURL = await getDownloadURL(storageRef)

            setProfilePicture(downloadURL)
            toast({
                title: "Profile Picture Updated",
                description: "Your profile picture has been uploaded successfully.",
            })
        } catch (error: any) {
            toast({
                title: "Upload Failed",
                description: error.message || "Failed to upload profile picture.",
                variant: "destructive",
            })
        } finally {
            setUploading(false)
        }
    }

    const formatIdleTime = (seconds: number) => {
        const mins = Math.floor(seconds / 60)
        const secs = seconds % 60
        return `${mins}m ${secs}s`
    }

    if (authLoading) {
        return (
            <div className="min-h-screen flex flex-col items-center justify-center bg-background">
                <div className="animate-spin rounded-full h-12 w-12 border-4 border-primary/30 border-t-primary" />
                <p className="mt-4 text-sm font-medium text-muted-foreground">Loading settings...</p>
            </div>
        )
    }

    return (
        <div className="min-h-screen bg-background">
            <header className="border-b border-border/50 bg-card/50 backdrop-blur-xl sticky top-0 z-50">
                <div className="container mx-auto px-8 py-6">
                    <div className="flex items-center gap-4">
                        <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => router.push("/")}
                            className="h-10 w-10 rounded-xl hover:bg-muted/50"
                        >
                            <ArrowLeft className="h-5 w-5" />
                        </Button>
                        <div>
                            <h1 className="text-3xl font-bold tracking-tight text-foreground">Settings</h1>
                            <p className="text-sm text-muted-foreground font-medium">Manage your account preferences</p>
                        </div>
                    </div>
                </div>
            </header>

            <main className="container mx-auto px-8 py-10 max-w-4xl">
                <div className="space-y-6">
                    {/* Profile Section */}
                    <Card className="border-border/50 bg-card/50 backdrop-blur-sm">
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                <User className="h-5 w-5" />
                                Profile Information
                            </CardTitle>
                            <CardDescription>Your account details and profile picture</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-6">
                            <div className="space-y-2">
                                <Label>Email Address</Label>
                                <Input value={user?.email || ""} disabled className="bg-muted/30" />
                            </div>

                            <div className="space-y-2">
                                <Label>Profile Picture</Label>
                                <div className="flex items-center gap-4">
                                    <div className="h-20 w-20 rounded-full bg-muted/30 flex items-center justify-center overflow-hidden">
                                        {profilePicture ? (
                                            <img
                                                src={profilePicture || "/placeholder.svg"}
                                                alt="Profile"
                                                className="h-full w-full object-cover"
                                            />
                                        ) : (
                                            <User className="h-10 w-10 text-muted-foreground" />
                                        )}
                                    </div>
                                    <div>
                                        <Input
                                            type="file"
                                            accept="image/*"
                                            onChange={handleProfilePictureUpload}
                                            className="hidden"
                                            id="profile-upload"
                                            disabled={uploading}
                                        />
                                        <Label htmlFor="profile-upload">
                                            <Button
                                                variant="outline"
                                                className="gap-2 rounded-xl bg-transparent"
                                                disabled={uploading}
                                                asChild
                                            >
                                                <span>
                                                    {uploading ? (
                                                        <>
                                                            <Loader2 className="h-4 w-4 animate-spin" />
                                                            Uploading...
                                                        </>
                                                    ) : (
                                                        <>
                                                            <Upload className="h-4 w-4" />
                                                            Upload Picture
                                                        </>
                                                    )}
                                                </span>
                                            </Button>
                                        </Label>
                                    </div>
                                </div>
                            </div>
                        </CardContent>
                    </Card>

                    {/* Security Section */}
                    <Card className="border-border/50 bg-card/50 backdrop-blur-sm">
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                <Lock className="h-5 w-5" />
                                Security
                            </CardTitle>
                            <CardDescription>Manage your password and security settings</CardDescription>
                        </CardHeader>
                        <CardContent>
                            <Button onClick={handleResetPassword} variant="outline" className="gap-2 rounded-xl bg-transparent">
                                <Lock className="h-4 w-4" />
                                Reset Password
                            </Button>
                            <p className="text-sm text-muted-foreground mt-2">
                                A password reset link will be sent to your email address
                            </p>
                        </CardContent>
                    </Card>

                    {/* Session Information */}
                    <Card className="border-border/50 bg-card/50 backdrop-blur-sm">
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                <Clock className="h-5 w-5" />
                                Session Information
                            </CardTitle>
                            <CardDescription>Your current session details</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="flex items-center justify-between py-3 border-b border-border/30">
                                <span className="text-sm text-muted-foreground font-medium">Last Login</span>
                                <span className="text-sm text-foreground font-semibold">{lastLogin || "Just now"}</span>
                            </div>
                            <div className="flex items-center justify-between py-3 border-b border-border/30">
                                <span className="text-sm text-muted-foreground font-medium">Idle Time</span>
                                <span className="text-sm text-foreground font-semibold">{formatIdleTime(idleTime)}</span>
                            </div>
                            <div className="flex items-center justify-between py-3">
                                <span className="text-sm text-muted-foreground font-medium">Auto Logout</span>
                                <span className="text-sm text-foreground font-semibold">30 minutes of inactivity</span>
                            </div>
                            {idleTime > 1500 && (
                                <div className="rounded-xl bg-warning/10 border border-warning/20 p-4">
                                    <p className="text-sm text-warning font-medium">
                                        Warning: You will be automatically logged out in {formatIdleTime(1800 - idleTime)}
                                    </p>
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </div>
            </main>
        </div>
    )
}

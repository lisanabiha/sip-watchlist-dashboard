"use client"

import { useState, useEffect } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import { verifyPasswordResetCode, confirmPasswordReset } from "firebase/auth"
import { auth } from "@/lib/firebaseClient"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { useToast } from "@/hooks/use-toast"
import { Loader2, Lock } from "lucide-react"

export default function ResetPasswordPage() {
    const [newPassword, setNewPassword] = useState("")
    const [confirmPassword, setConfirmPassword] = useState("")
    const [isValidCode, setIsValidCode] = useState(false)
    const [isLoading, setIsLoading] = useState(true)
    const [email, setEmail] = useState("")
    const [error, setError] = useState("")
    const router = useRouter()
    const searchParams = useSearchParams()
    const oobCode = searchParams.get("oobCode")
    const { toast } = useToast()

    useEffect(() => {
        const verifyCode = async () => {
            if (!oobCode) return
            try {
                const userEmail = await verifyPasswordResetCode(auth, oobCode)
                setEmail(userEmail)
                setIsValidCode(true)
            } catch (err: any) {
                setError("Invalid or expired reset link. Please request a new one.")
            } finally {
                setIsLoading(false)
            }
        }

        verifyCode()
    }, [oobCode])

    const validatePassword = (password: string) => {
        const regex = /^(?=.*[A-Z])(?=.*\d).{6,}$/
        return regex.test(password)
    }

    const handleResetPassword = async (e: React.FormEvent) => {
        e.preventDefault()
        setError("")

        if (newPassword !== confirmPassword) {
            setError("Passwords do not match.")
            return
        }

        if (!validatePassword(newPassword)) {
            setError("Password must have at least 6 characters, 1 uppercase letter, and 1 number.")
            return
        }

        try {
            await confirmPasswordReset(auth, oobCode!, newPassword)
            toast({
                title: "Password Reset Successful!",
                description: "You can now log in with your new password.",
            })
            router.push("/login")
        } catch (err: any) {
            setError("Failed to reset password. Please try again.")
        }
    }

    if (isLoading) {
        return (
            <div className="min-h-screen flex items-center justify-center text-muted-foreground">
                <Loader2 className="h-6 w-6 animate-spin mr-2" /> Verifying link...
            </div>
        )
    }

    return (
        <div className="min-h-screen bg-background flex items-center justify-center p-4">
            <Card className="w-full max-w-md border-border/50 bg-card/50 backdrop-blur-sm">
                <CardHeader className="space-y-3 text-center">
                    <div className="mx-auto h-14 w-14 rounded-2xl bg-primary/10 flex items-center justify-center">
                        <Lock className="h-7 w-7 text-primary" />
                    </div>
                    <CardTitle className="text-2xl font-bold tracking-tight">Reset Password</CardTitle>
                    <CardDescription>
                        {isValidCode
                            ? `Reset password for ${email}`
                            : "Invalid or expired link. Please request again."}
                    </CardDescription>
                </CardHeader>
                {isValidCode && (
                    <CardContent>
                        <form onSubmit={handleResetPassword} className="space-y-5">
                            <div className="space-y-2">
                                <Label htmlFor="newPassword" className="text-sm font-semibold">
                                    New Password
                                </Label>
                                <Input
                                    id="newPassword"
                                    type="password"
                                    placeholder="Enter new password"
                                    value={newPassword}
                                    onChange={(e) => setNewPassword(e.target.value)}
                                    required
                                    className="h-11 rounded-xl border-border/50 bg-background/50"
                                />
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="confirmPassword" className="text-sm font-semibold">
                                    Confirm Password
                                </Label>
                                <Input
                                    id="confirmPassword"
                                    type="password"
                                    placeholder="Re-enter new password"
                                    value={confirmPassword}
                                    onChange={(e) => setConfirmPassword(e.target.value)}
                                    required
                                    className="h-11 rounded-xl border-border/50 bg-background/50"
                                />
                            </div>

                            {error && <p className="text-sm text-destructive font-medium">{error}</p>}

                            <Button
                                type="submit"
                                className="w-full h-11 rounded-xl bg-primary hover:bg-primary/90 shadow-lg shadow-primary/20"
                            >
                                Reset Password
                            </Button>
                        </form>
                    </CardContent>
                )}
            </Card>
        </div>
    )
}

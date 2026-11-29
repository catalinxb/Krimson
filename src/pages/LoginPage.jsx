import { useState, useEffect } from "react";
import { useNavigate, Link } from "react-router-dom";
import { Eye, EyeOff, Loader2, AlertTriangle, UserRound, Lock, KeyRound, Clock } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { AuthLayout } from "../components/AuthLayout";

export function LoginPage() {
    const navigate = useNavigate();
    const { login, isLoading, error: authError } = useAuth();
    const [formData, setFormData] = useState({ usernameOrEmail: "", password: "" });
    const [twoFactorCode, setTwoFactorCode] = useState("");
    const [needs2FA, setNeeds2FA] = useState(false);
    const [failed, setFailed] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [logoutReason] = useState(() => window.localStorage.getItem("krimson_logout_reason"));

    useEffect(() => {
        window.localStorage.removeItem("krimson_logout_reason");
    }, []);

    // Prefer the backend's message (e.g. "Account locked") when available
    const error = failed ? (authError || "Invalid username/email or password") : "";

    // If the request is slow, the hosted server is probably waking up from sleep
    const [slow, setSlow] = useState(false);
    useEffect(() => {
        if (!isLoading) return;
        const t = setTimeout(() => setSlow(true), 4000);
        return () => { clearTimeout(t); setSlow(false); };
    }, [isLoading]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setFailed(false);

        const result = await login(formData.usernameOrEmail.trim(), formData.password, needs2FA ? twoFactorCode : undefined);
        if (result?.requires2FA) {
            setNeeds2FA(true);
            return;
        }
        if (result) navigate("/terminal");
        else setFailed(true);
    };

    return (
        <AuthLayout
            title={needs2FA ? "Two-factor verification" : "Welcome back"}
            subtitle={needs2FA ? "Enter the 6-digit code from your authenticator app." : "Sign in to access your trading terminal."}
            footer={
                <>
                    Don't have an account?{" "}
                    <Link to="/register" className="font-medium text-primary hover:underline">Create one</Link>
                </>
            }
        >
            <div className="space-y-3 mb-5">
                {logoutReason === "inactivity" && (
                    <div className="alert alert-warning"><Clock /> You were signed out due to inactivity. Please sign in again.</div>
                )}
                {logoutReason === "expired" && (
                    <div className="alert alert-warning"><Clock /> Your session expired. Please sign in again.</div>
                )}
                {error && (
                    <div className="alert alert-danger" role="alert"><AlertTriangle /> {error}</div>
                )}
                {isLoading && slow && (
                    <div className="alert alert-warning" role="status">
                        <Clock /> Waking up the server. On free hosting this can take up to a minute after a period of inactivity.
                    </div>
                )}
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
                {!needs2FA ? (
                    <>
                        <div>
                            <label htmlFor="usernameOrEmail" className="field-label">Username or email</label>
                            <div className="field">
                                <UserRound />
                                <input
                                    id="usernameOrEmail"
                                    name="usernameOrEmail"
                                    type="text"
                                    autoComplete="username"
                                    value={formData.usernameOrEmail}
                                    onChange={(e) => setFormData({ ...formData, usernameOrEmail: e.target.value })}
                                    required
                                    disabled={isLoading}
                                    placeholder="you@example.com"
                                    autoFocus
                                />
                            </div>
                        </div>
                        <div>
                            <div className="flex items-center justify-between">
                                <label htmlFor="password" className="field-label">Password</label>
                                <Link to="/forgot-password" className="mb-1.5 text-xs font-medium text-primary hover:underline">Forgot password?</Link>
                            </div>
                            <div className="field">
                                <Lock />
                                <input
                                    id="password"
                                    name="password"
                                    type={showPassword ? "text" : "password"}
                                    autoComplete="current-password"
                                    value={formData.password}
                                    onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                                    required
                                    disabled={isLoading}
                                    placeholder="••••••••"
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword(!showPassword)}
                                    className="text-subtle-foreground hover:text-foreground"
                                    aria-label={showPassword ? "Hide password" : "Show password"}
                                >
                                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                </button>
                            </div>
                        </div>
                    </>
                ) : (
                    <div>
                        <label htmlFor="twoFactorCode" className="field-label">Authentication code</label>
                        <div className="field">
                            <KeyRound />
                            <input
                                id="twoFactorCode"
                                inputMode="numeric"
                                autoComplete="one-time-code"
                                value={twoFactorCode}
                                onChange={(e) => setTwoFactorCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                                placeholder="000000"
                                className="num tracking-[0.5em]"
                                autoFocus
                                required
                            />
                        </div>
                        <button type="button" onClick={() => { setNeeds2FA(false); setTwoFactorCode(""); }} className="mt-2 text-xs text-muted-foreground hover:text-foreground">
                            ← Use a different account
                        </button>
                    </div>
                )}

                <button type="submit" disabled={isLoading || (needs2FA && twoFactorCode.length !== 6)} className="btn btn-primary btn-lg w-full !mt-6">
                    {isLoading ? (<><Loader2 className="animate-spin" /> Signing in…</>) : needs2FA ? "Verify & sign in" : "Sign in"}
                </button>
            </form>
        </AuthLayout>
    );
}

import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Mail, Lock, Loader2, AlertTriangle, CheckCircle2, Eye, EyeOff, Check } from "lucide-react";
import { AuthLayout } from "../components/AuthLayout";
import { useAuth } from "../context/AuthContext";

const REQUIREMENTS = [
    { label: "8+ characters", test: (p) => p.length >= 8 },
    { label: "Uppercase letter", test: (p) => /[A-Z]/.test(p) },
    { label: "Lowercase letter", test: (p) => /[a-z]/.test(p) },
    { label: "Number", test: (p) => /[0-9]/.test(p) },
];

export function ForgotPasswordPage() {
    const { forgotPassword } = useAuth();
    const [email, setEmail] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [sent, setSent] = useState(null);

    const submit = async (e) => {
        e.preventDefault();
        setError("");
        setBusy(true);
        try {
            setSent(await forgotPassword(email.trim()));
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    };

    return (
        <AuthLayout
            title={sent ? "Check your email" : "Forgot your password?"}
            subtitle={sent ? `If an account exists for ${email}, we've sent a link to reset your password. It expires in 1 hour.` : "Enter your account email and we'll send you a reset link."}
            footer={<>Remembered it? <Link to="/login" className="font-medium text-primary hover:underline">Back to sign in</Link></>}
        >
            {sent ? (
                <div className="space-y-4">
                    <div className="alert alert-success"><CheckCircle2 /> Request received. Don't forget to check your spam folder.</div>
                    {sent.devResetUrl && (
                        <div className="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">
                            <div className="mb-1 font-semibold text-foreground">Development mode</div>
                            Email isn't configured on this server, so here's the link directly:{" "}
                            <a href={sent.devResetUrl} className="break-all font-medium text-primary hover:underline">Open reset link</a>
                        </div>
                    )}
                    <button className="btn btn-secondary w-full" onClick={() => setSent(null)}>Use a different email</button>
                </div>
            ) : (
                <form onSubmit={submit} className="space-y-4">
                    {error && <div className="alert alert-danger" role="alert"><AlertTriangle /> {error}</div>}
                    <div>
                        <label htmlFor="email" className="field-label">Email address</label>
                        <div className="field">
                            <Mail />
                            <input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required autoFocus />
                        </div>
                    </div>
                    <button type="submit" disabled={busy} className="btn btn-primary btn-lg w-full">
                        {busy ? <><Loader2 className="animate-spin" /> Sending…</> : "Send reset link"}
                    </button>
                </form>
            )}
        </AuthLayout>
    );
}

export function ResetPasswordPage() {
    const { resetPassword } = useAuth();
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const tokenId = params.get("tokenId");
    const token = params.get("token");
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [show, setShow] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [done, setDone] = useState(false);

    const passed = REQUIREMENTS.filter((r) => r.test(password)).length;

    const submit = async (e) => {
        e.preventDefault();
        if (passed < REQUIREMENTS.length) return setError("Password does not meet all requirements");
        if (password !== confirmPassword) return setError("Passwords do not match");
        setError("");
        setBusy(true);
        try {
            await resetPassword(tokenId, token, password);
            setDone(true);
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    };

    if (!tokenId || !token) {
        return (
            <AuthLayout title="Invalid reset link" subtitle="This link is incomplete. Request a new one and use the full link from the email.">
                <Link to="/forgot-password" className="btn btn-primary btn-lg w-full">Request a new link</Link>
            </AuthLayout>
        );
    }

    if (done) {
        return (
            <AuthLayout title="Password updated" subtitle="You've been signed out of all devices. Sign in with your new password.">
                <div className="alert alert-success mb-5"><CheckCircle2 /> Your password has been reset.</div>
                <button className="btn btn-primary btn-lg w-full" onClick={() => navigate("/login")}>Go to sign in</button>
            </AuthLayout>
        );
    }

    return (
        <AuthLayout title="Choose a new password" subtitle="Pick something you haven't used before."
            footer={<Link to="/login" className="font-medium text-primary hover:underline">Back to sign in</Link>}>
            <form onSubmit={submit} className="space-y-4">
                {error && (
                    <div className="alert alert-danger" role="alert">
                        <AlertTriangle />
                        <span>{error}{/expired|invalid/i.test(error) && <> · <Link to="/forgot-password" className="underline">request a new link</Link></>}</span>
                    </div>
                )}
                <div>
                    <label htmlFor="password" className="field-label">New password</label>
                    <div className="field">
                        <Lock />
                        <input id="password" type={show ? "text" : "password"} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus />
                        <button type="button" onClick={() => setShow((v) => !v)} className="text-subtle-foreground hover:text-foreground" aria-label={show ? "Hide password" : "Show password"}>
                            {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                    </div>
                    <div className="mt-2.5 grid grid-cols-4 gap-1.5">
                        {REQUIREMENTS.map((_, i) => <div key={i} className={`h-1 rounded-full ${i < passed ? (passed === 4 ? "bg-success" : "bg-primary") : "bg-muted"}`} />)}
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
                        {REQUIREMENTS.map((r) => (
                            <div key={r.label} className={`flex items-center gap-1.5 text-xs ${r.test(password) ? "text-success" : "text-subtle-foreground"}`}>
                                <Check className="h-3 w-3" /> {r.label}
                            </div>
                        ))}
                    </div>
                </div>
                <div>
                    <label htmlFor="confirmPassword" className="field-label">Confirm new password</label>
                    <div className={`field ${confirmPassword && confirmPassword !== password ? "!border-destructive" : ""}`}>
                        <Lock />
                        <input id="confirmPassword" type={show ? "text" : "password"} autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required />
                    </div>
                </div>
                <button type="submit" disabled={busy} className="btn btn-primary btn-lg w-full">
                    {busy ? <><Loader2 className="animate-spin" /> Updating…</> : "Reset password"}
                </button>
            </form>
        </AuthLayout>
    );
}

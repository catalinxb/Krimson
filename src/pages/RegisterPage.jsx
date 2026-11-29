import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { Eye, EyeOff, Loader2, Check, AlertTriangle, AtSign, Mail, Lock } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { AuthLayout } from "../components/AuthLayout";

const passwordRequirements = [
    { label: "8+ characters", test: (pwd) => pwd.length >= 8 },
    { label: "Uppercase letter", test: (pwd) => /[A-Z]/.test(pwd) },
    { label: "Lowercase letter", test: (pwd) => /[a-z]/.test(pwd) },
    { label: "Number", test: (pwd) => /[0-9]/.test(pwd) },
];

export function RegisterPage() {
    const navigate = useNavigate();
    const { register, isLoading, error: authError } = useAuth();
    const [formData, setFormData] = useState({ email: "", username: "", password: "", confirmPassword: "" });
    const [error, setError] = useState("");
    const [showPassword, setShowPassword] = useState(false);

    const set = (key) => (e) => setFormData({ ...formData, [key]: e.target.value });
    const passed = passwordRequirements.filter((r) => r.test(formData.password)).length;
    const mismatch = formData.confirmPassword && formData.password !== formData.confirmPassword;

    const validateForm = () => {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) return "Please enter a valid email address";
        if (formData.username) {
            if (formData.username.length < 3 || formData.username.length > 30) return "Username must be 3-30 characters";
            if (!/^[a-zA-Z0-9]+$/.test(formData.username)) return "Username must be letters and numbers only";
        }
        if (passed < passwordRequirements.length) return "Password does not meet all requirements";
        if (formData.password !== formData.confirmPassword) return "Passwords do not match";
        return "";
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        const validation = validateForm();
        setError(validation);
        if (validation) return;

        const user = await register(formData.email, formData.password, formData.username || undefined, formData.username || undefined);
        if (user) navigate("/terminal");
        else setError(authError || "Registration failed. Please try again.");
    };

    return (
        <AuthLayout
            title="Create your account"
            subtitle="Start journaling and analysing your trades in minutes."
            footer={
                <>
                    Already have an account?{" "}
                    <Link to="/login" className="font-medium text-primary hover:underline">Sign in</Link>
                </>
            }
        >
            {error && <div className="alert alert-danger mb-5" role="alert"><AlertTriangle /> {error}</div>}

            <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                    <label htmlFor="email" className="field-label">Email address</label>
                    <div className="field">
                        <Mail />
                        <input id="email" name="email" type="email" autoComplete="email" value={formData.email} onChange={set("email")} required disabled={isLoading} placeholder="you@example.com" />
                    </div>
                </div>

                <div>
                    <label htmlFor="username" className="field-label">
                        Username <span className="text-subtle-foreground font-normal">(optional)</span>
                    </label>
                    <div className="field">
                        <AtSign />
                        <input id="username" name="username" type="text" autoComplete="username" value={formData.username} onChange={set("username")} disabled={isLoading} placeholder="trader42" />
                    </div>
                </div>

                <div>
                    <label htmlFor="password" className="field-label">Password</label>
                    <div className="field">
                        <Lock />
                        <input id="password" name="password" type={showPassword ? "text" : "password"} autoComplete="new-password" value={formData.password} onChange={set("password")} required disabled={isLoading} placeholder="Create a password" />
                        <button type="button" onClick={() => setShowPassword(!showPassword)} className="text-subtle-foreground hover:text-foreground" aria-label={showPassword ? "Hide password" : "Show password"}>
                            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                    </div>
                    {/* Strength meter */}
                    <div className="mt-2.5 grid grid-cols-4 gap-1.5">
                        {passwordRequirements.map((_, i) => (
                            <div key={i} className={`h-1 rounded-full transition-colors ${i < passed ? (passed === 4 ? "bg-success" : "bg-primary") : "bg-muted"}`} />
                        ))}
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
                        {passwordRequirements.map((req) => {
                            const ok = req.test(formData.password);
                            return (
                                <div key={req.label} className={`flex items-center gap-1.5 text-xs ${ok ? "text-success" : "text-subtle-foreground"}`}>
                                    <Check className={`h-3 w-3 ${ok ? "opacity-100" : "opacity-40"}`} /> {req.label}
                                </div>
                            );
                        })}
                    </div>
                </div>

                <div>
                    <label htmlFor="confirmPassword" className="field-label">Confirm password</label>
                    <div className={`field ${mismatch ? "!border-destructive" : ""}`}>
                        <Lock />
                        <input id="confirmPassword" name="confirmPassword" type={showPassword ? "text" : "password"} autoComplete="new-password" value={formData.confirmPassword} onChange={set("confirmPassword")} required disabled={isLoading} placeholder="Repeat your password" />
                    </div>
                    {mismatch && <p className="mt-1.5 text-xs text-destructive">Passwords do not match</p>}
                </div>

                <button type="submit" disabled={isLoading} className="btn btn-primary btn-lg w-full !mt-6">
                    {isLoading ? (<><Loader2 className="animate-spin" /> Creating account…</>) : "Create account"}
                </button>
            </form>
        </AuthLayout>
    );
}

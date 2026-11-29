import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2, AlertTriangle, Loader2 } from "lucide-react";
import { AuthLayout } from "../components/AuthLayout";
import { useAuth } from "../context/AuthContext";

export function VerifyEmailPage() {
    const [params] = useSearchParams();
    const { verifyEmail, isAuthenticated, updateUser } = useAuth();
    const [state, setState] = useState({ status: "working", message: "" });
    const ran = useRef(false);

    useEffect(() => {
        if (ran.current) return; // verification links are single-use; don't run twice in StrictMode
        ran.current = true;
        const id = params.get("id");
        const token = params.get("token");
        if (!id || !token) {
            setState({ status: "error", message: "This link is incomplete. Use the full link from the email." });
            return;
        }
        verifyEmail(id, token)
            .then(() => {
                if (isAuthenticated) updateUser((u) => ({ ...u, emailVerified: true }));
                setState({ status: "ok", message: "" });
            })
            .catch((err) => setState({ status: "error", message: err.message }));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    if (state.status === "working") {
        return (
            <AuthLayout title="Verifying your email…">
                <div className="flex justify-center py-6"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
            </AuthLayout>
        );
    }

    return state.status === "ok" ? (
        <AuthLayout title="Email verified" subtitle="Thanks! Your email address is confirmed.">
            <div className="alert alert-success mb-5"><CheckCircle2 /> You can now recover your account by email if you ever need to.</div>
            <Link to={isAuthenticated ? "/terminal" : "/login"} className="btn btn-primary btn-lg w-full">{isAuthenticated ? "Go to terminal" : "Sign in"}</Link>
        </AuthLayout>
    ) : (
        <AuthLayout title="Couldn't verify your email" subtitle={state.message}>
            <div className="alert alert-danger mb-5"><AlertTriangle /> Links expire after 48 hours and work once. You can request a new one from your profile.</div>
            <Link to={isAuthenticated ? "/profile?section=security" : "/login"} className="btn btn-primary btn-lg w-full">{isAuthenticated ? "Go to profile" : "Sign in"}</Link>
        </AuthLayout>
    );
}

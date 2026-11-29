import { useState } from "react";
import { Mail, X, Loader2 } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "./feedback";

const DISMISS_KEY = "krimson_verify_banner_dismissed";

// Slim banner asking users to confirm their email. Dismissed for the browser session.
export function VerifyEmailBanner() {
    const { currentUser, resendVerification } = useAuth();
    const { toast } = useToast();
    const [dismissed, setDismissed] = useState(() => {
        try { return sessionStorage.getItem(DISMISS_KEY) === "1"; } catch { return false; }
    });
    const [busy, setBusy] = useState(false);
    const [devLink, setDevLink] = useState(currentUser?.devVerifyUrl || null);

    if (!currentUser || currentUser.emailVerified !== false || dismissed) return null;

    const dismiss = () => {
        setDismissed(true);
        try { sessionStorage.setItem(DISMISS_KEY, "1"); } catch { /* ignore */ }
    };

    const resend = async () => {
        setBusy(true);
        try {
            const res = await resendVerification();
            if (res.devVerifyUrl) setDevLink(res.devVerifyUrl);
            toast({ type: "success", title: "Verification email sent", description: currentUser.email });
        } catch (err) {
            toast({ type: "error", title: "Couldn't send email", description: err.message });
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="relative border-b border-warning/30 bg-warning-soft">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 text-sm sm:px-6">
                <span className="flex items-center gap-2 text-foreground"><Mail className="h-4 w-4 text-warning" /> Please confirm your email address ({currentUser.email}).</span>
                <button className="font-medium text-primary hover:underline disabled:opacity-50" onClick={resend} disabled={busy}>
                    {busy ? <Loader2 className="inline h-3.5 w-3.5 animate-spin" /> : "Resend link"}
                </button>
                {devLink && <a href={devLink} className="text-xs text-muted-foreground underline">Dev: open verification link</a>}
                <button className="ml-auto text-subtle-foreground hover:text-foreground" onClick={dismiss} aria-label="Dismiss"><X className="h-4 w-4" /></button>
            </div>
        </div>
    );
}

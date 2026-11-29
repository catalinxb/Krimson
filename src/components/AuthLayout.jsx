import { Link } from "react-router-dom";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { Logo } from "./kit";

const POINTS = [
    "Journal trades with reviews and chart screenshots",
    "Track win rate, equity curve and monthly P&L",
    "Protected with sessions, roles and 2FA",
];

export function AuthLayout({ title, subtitle, children, footer }) {
    return (
        <div className="min-h-screen bg-background text-foreground grid lg:grid-cols-[1fr_1.05fr]">
            {/* Brand panel */}
            <aside className="relative hidden lg:flex flex-col justify-between overflow-hidden border-r border-border bg-surface p-10">
                <div className="pointer-events-none absolute inset-0 bg-grid opacity-70" />
                <div className="pointer-events-none absolute -left-40 -top-40 h-[520px] w-[520px] rounded-full bg-primary/25 blur-[120px]" />
                <div className="pointer-events-none absolute -bottom-48 right-[-120px] h-[420px] w-[420px] rounded-full bg-primary/15 blur-[120px]" />

                <Link to="/" className="relative z-10"><Logo /></Link>

                <div className="relative z-10 max-w-md">
                    <h2 className="text-4xl font-bold leading-tight tracking-[-0.03em]">
                        Invisible in the noise.
                        <br />
                        <span className="text-primary">Clear in the books.</span>
                    </h2>
                    <ul className="mt-8 space-y-3">
                        {POINTS.map((p) => (
                            <li key={p} className="flex items-start gap-3 text-sm text-muted-foreground">
                                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" /> {p}
                            </li>
                        ))}
                    </ul>
                </div>

                <p className="relative z-10 text-xs text-subtle-foreground">© {new Date().getFullYear()} Krimson</p>
            </aside>

            {/* Form */}
            <main className="relative flex flex-col px-4 py-8 sm:px-8">
                <div className="flex items-center justify-between">
                    <Link to="/" className="btn btn-ghost btn-sm -ml-2"><ArrowLeft /> Back</Link>
                    <Link to="/" className="lg:hidden"><Logo size="sm" /></Link>
                </div>
                <div className="flex flex-1 items-center justify-center py-10">
                    <div className="w-full max-w-[400px]">
                        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">{title}</h1>
                        {subtitle && <p className="mt-2 text-sm text-muted-foreground">{subtitle}</p>}
                        <div className="mt-8">{children}</div>
                        {footer && <div className="mt-8 text-center text-sm text-muted-foreground">{footer}</div>}
                    </div>
                </div>
            </main>
        </div>
    );
}

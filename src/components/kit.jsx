// Small presentational building blocks shared by every page.
import { cn } from "../lib/utils";

// Brand mark: three rising candlesticks, the last one in crimson.
export function LogoMark({ className }) {
    return (
        <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className}>
            <g strokeLinecap="round">
                <line x1="6" y1="15" x2="6" y2="29" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.6" />
                <rect x="3.5" y="18" width="5" height="8" rx="1.4" fill="currentColor" fillOpacity="0.35" />
                <line x1="15" y1="9" x2="15" y2="26" stroke="currentColor" strokeOpacity="0.7" strokeWidth="1.6" />
                <rect x="12.5" y="12" width="5" height="11" rx="1.4" fill="currentColor" fillOpacity="0.7" />
                <line x1="25" y1="2" x2="25" y2="23" stroke="#dc2626" strokeWidth="1.6" />
                <rect x="22.5" y="5" width="5" height="15" rx="1.4" fill="#dc2626" />
            </g>
        </svg>
    );
}

export function Logo({ className, size = "md", markOnly = false }) {
    const mark = size === "lg" ? "h-9 w-9" : size === "sm" ? "h-6 w-6" : "h-7 w-7";
    const text = size === "lg" ? "text-2xl" : size === "sm" ? "text-base" : "text-lg";
    return (
        <span className={cn("inline-flex items-center gap-2 text-foreground", className)}>
            <LogoMark className={cn(mark, "drop-shadow-[0_0_10px_rgba(220,38,38,0.35)]")} />
            {!markOnly && (
                <span className={cn("font-bold tracking-[-0.04em] leading-none", text)}>
                    krimson<span className="text-primary">.</span>
                </span>
            )}
        </span>
    );
}

export function PageHeader({ eyebrow, title, description, actions, children }) {
    return (
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between mb-6 sm:mb-8">
            <div className="min-w-0">
                {eyebrow && <div className="eyebrow mb-2 flex items-center gap-2">{eyebrow}</div>}
                <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">{title}</h1>
                {description && <p className="mt-1.5 text-sm text-muted-foreground max-w-2xl">{description}</p>}
                {children}
            </div>
            {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
    );
}

export function Panel({ title, description, icon: Icon, actions, className, bodyClassName, children }) {
    return (
        <section className={cn("panel", className)}>
            {(title || actions) && (
                <div className="panel-header">
                    <div className="flex items-start gap-3 min-w-0">
                        {Icon && (
                            <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                                <Icon className="h-4 w-4" />
                            </span>
                        )}
                        <div className="min-w-0">
                            {title && <h2 className="text-base font-semibold">{title}</h2>}
                            {description && <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">{description}</p>}
                        </div>
                    </div>
                    {actions}
                </div>
            )}
            <div className={cn("p-5", bodyClassName)}>{children}</div>
        </section>
    );
}

const TONES = {
    default: "text-foreground",
    success: "text-success",
    danger: "text-destructive",
    warning: "text-warning",
    primary: "text-primary",
};

export function StatCard({ label, value, hint, icon: Icon, tone = "default", accent = false }) {
    return (
        <div
            className={cn(
                "panel relative overflow-hidden p-4 sm:p-5",
                accent && "before:absolute before:inset-x-0 before:top-0 before:h-px before:bg-gradient-to-r before:from-transparent before:via-primary before:to-transparent"
            )}
        >
            <div className="flex items-center justify-between gap-2">
                <span className="eyebrow truncate">{label}</span>
                {Icon && <Icon className={cn("h-4 w-4 shrink-0", tone === "default" ? "text-subtle-foreground" : TONES[tone])} />}
            </div>
            <div className={cn("num mt-3 text-xl sm:text-2xl lg:text-[1.75rem] font-semibold leading-none", TONES[tone])}>{value}</div>
            {hint && <div className="mt-2 text-xs text-muted-foreground truncate">{hint}</div>}
        </div>
    );
}

export function StatusBadge({ status }) {
    const cls = status === "winner" ? "badge-success" : status === "loser" ? "badge-danger" : "badge-warning";
    return <span className={cn("badge", cls)}>{status}</span>;
}

export function DirectionBadge({ direction }) {
    return (
        <span className={cn("badge", direction === "long" ? "badge-success" : "badge-danger")}>
            {direction === "long" ? "▲" : "▼"} {direction}
        </span>
    );
}

export function EmptyState({ icon: Icon, title, description, action }) {
    return (
        <div className="flex flex-col items-center justify-center text-center px-6 py-14">
            {Icon && (
                <span className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-primary-soft text-primary">
                    <Icon className="h-5 w-5" />
                </span>
            )}
            <div className="text-base font-semibold">{title}</div>
            {description && <p className="mt-1 text-sm text-muted-foreground max-w-sm">{description}</p>}
            {action && <div className="mt-5">{action}</div>}
        </div>
    );
}

export function Spinner({ className }) {
    return (
        <span
            className={cn("inline-block h-5 w-5 animate-spin rounded-full border-2 border-border-strong border-t-primary", className)}
            role="status"
            aria-label="Loading"
        />
    );
}

export function FullPageLoader() {
    return (
        <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-4">
            <Logo />
            <Spinner />
        </div>
    );
}

// Shared Recharts tooltip style
export const chartTooltipStyle = {
    backgroundColor: "var(--popover)",
    border: "1px solid var(--border-strong)",
    borderRadius: "10px",
    color: "var(--foreground)",
    fontSize: 12,
    boxShadow: "0 12px 32px -12px rgba(0,0,0,0.5)",
};

export const chartAxisProps = {
    stroke: "var(--border)",
    tick: { fill: "var(--muted-foreground)", fontSize: 11 },
    tickLine: false,
    axisLine: false,
};

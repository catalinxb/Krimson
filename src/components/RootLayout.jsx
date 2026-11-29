import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { LayoutDashboard, LineChart, UserRound, ShieldCheck, LogOut, Moon, Sun, ChevronDown, Users, NotebookTabs, BookOpen } from "lucide-react";
import { VerifyEmailBanner } from "./VerifyEmailBanner";
import { useTheme } from "../context/ThemeContext";
import { useAuth } from "../context/AuthContext";
import { useTrades } from "../context/TradeContext";
import { SessionWarning } from "./SessionWarning";
import { Logo } from "./kit";

function initialsOf(name = "") {
    const parts = name.trim().split(/[\s@._-]+/).filter(Boolean);
    return ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toUpperCase() || "K";
}

function UserMenu() {
    const { currentUser, logout, hasRole } = useAuth();
    const navigate = useNavigate();
    const [open, setOpen] = useState(false);
    const ref = useRef(null);

    useEffect(() => {
        if (!open) return;
        const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
        const esc = (e) => { if (e.key === "Escape") setOpen(false); };
        document.addEventListener("mousedown", close);
        document.addEventListener("keydown", esc);
        return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
    }, [open]);

    const name = currentUser?.profile?.displayName || currentUser?.username || currentUser?.email || "Trader";
    const isAdmin = hasRole("admin");

    return (
        <div className="relative" ref={ref}>
            <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                className="flex items-center gap-2 rounded-lg border border-border bg-elevated pl-1 pr-2 h-9 hover:border-border-strong transition-colors"
                aria-haspopup="menu"
                aria-expanded={open}
            >
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-primary-soft text-primary text-xs font-semibold">
                    {initialsOf(name)}
                </span>
                <span className="hidden md:block max-w-[140px] truncate text-sm font-medium">{name}</span>
                <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
            </button>
            {open && (
                <div role="menu" className="absolute right-0 mt-2 w-64 panel p-1.5 z-50">
                    <div className="px-3 py-2.5">
                        <div className="text-sm font-semibold truncate">{name}</div>
                        <div className="text-xs text-muted-foreground truncate">{currentUser?.email}</div>
                        <div className="mt-2 flex flex-wrap gap-1">
                            {(currentUser?.roles?.length ? currentUser.roles : [{ name: "trader" }]).map((r) => (
                                <span key={r.name} className={`badge ${r.name === "admin" ? "badge-primary" : "badge-neutral"}`}>{r.name}</span>
                            ))}
                        </div>
                    </div>
                    <div className="h-px bg-border my-1" />
                    <button role="menuitem" onClick={() => { setOpen(false); navigate("/profile"); }} className="nav-link w-full">
                        <UserRound /> Profile & security
                    </button>
                    {isAdmin && (
                        <button role="menuitem" onClick={() => { setOpen(false); navigate("/admin/logs"); }} className="nav-link w-full">
                            <ShieldCheck /> Admin audit logs
                        </button>
                    )}
                    <div className="h-px bg-border my-1" />
                    <button
                        role="menuitem"
                        onClick={() => { setOpen(false); logout(); navigate("/login"); }}
                        className="nav-link w-full hover:!text-destructive"
                    >
                        <LogOut /> Sign out
                    </button>
                </div>
            )}
        </div>
    );
}

export function RootLayout() {
    const { theme, saveTheme } = useTheme();
    const { hasRole, currentUser } = useAuth();
    const { saveProfile } = useTrades();
    const isAdmin = hasRole("admin");

    // The account's saved theme wins (so it follows you across devices)
    const accountTheme = currentUser?.profile?.theme;
    useEffect(() => {
        if (accountTheme && accountTheme !== theme) saveTheme(accountTheme);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [accountTheme]);

    const toggleTheme = () => {
        const next = theme === "light" ? "dark" : "light";
        saveTheme(next);
        saveProfile({ theme: next }).catch(() => {});
    };

    const links = [
        { to: "/terminal", label: "Terminal", icon: LayoutDashboard },
        { to: "/vault", label: "Analytics", icon: LineChart },
        { to: "/journal", label: "Journal", icon: NotebookTabs },
        { to: "/playbook", label: "Playbook", icon: BookOpen },
        ...(isAdmin
            ? [
                { to: "/admin/users", label: "Users", icon: Users },
                { to: "/admin/logs", label: "Audit", icon: ShieldCheck },
            ]
            : []),
    ];

    return (
        <div className={`min-h-screen bg-background text-foreground ${theme === "light" ? "light" : "dark"}`}>
            <div className="pointer-events-none fixed inset-0 bg-grid [mask-image:linear-gradient(to_bottom,black,transparent_60%)]" />
            <div className="pointer-events-none fixed inset-x-0 top-0 h-[420px] bg-crimson-glow" />

            <header className="sticky top-0 z-40 border-b border-border bg-background/75 backdrop-blur-xl">
                <div className="mx-auto max-w-7xl px-4 sm:px-6">
                    <div className="flex h-16 items-center justify-between gap-4">
                        <div className="flex items-center gap-6 min-w-0">
                            <NavLink to="/terminal" aria-label="Krimson home"><Logo /></NavLink>
                            <nav className="hidden md:flex items-center gap-1">
                                {links.map(({ to, label, icon: Icon }) => (
                                    <NavLink key={to} to={to} className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}>
                                        <Icon /> {label}
                                    </NavLink>
                                ))}
                            </nav>
                        </div>
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={toggleTheme}
                                className="btn btn-ghost btn-icon"
                                aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
                                title="Toggle theme"
                            >
                                {theme === "light" ? <Moon /> : <Sun />}
                            </button>
                            <UserMenu />
                        </div>
                    </div>
                    {/* Mobile nav */}
                    <nav className="md:hidden -mx-1 flex items-center gap-1 overflow-x-auto pb-2">
                        {links.map(({ to, label, icon: Icon }) => (
                            <NavLink key={to} to={to} className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}>
                                <Icon /> {label}
                            </NavLink>
                        ))}
                    </nav>
                </div>
            </header>

            <VerifyEmailBanner />
            <main className="relative mx-auto max-w-7xl px-4 sm:px-6 py-6 sm:py-10 pb-24">
                <Outlet />
            </main>
            <SessionWarning />
        </div>
    );
}

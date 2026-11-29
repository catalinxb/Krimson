import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Users, Search, RefreshCw, ShieldCheck, ShieldOff, KeyRound, LogOut, Trash2, MoreHorizontal, Check, Copy, UserCheck, UserX, Lock, Shield } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useConfirm, useToast } from "../components/feedback";
import { PageHeader, StatCard, EmptyState, Spinner } from "../components/kit";

function timeAgo(value) {
    if (!value) return "Never";
    const diff = Date.now() - new Date(value).getTime();
    const mins = Math.round(diff / 60000);
    if (mins < 1) return "Just now";
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.round(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.round(hrs / 24);
    if (days < 30) return `${days}d ago`;
    return new Date(value).toLocaleDateString();
}

function RoleEditor({ user, roles, onSave, disabledReason }) {
    const [open, setOpen] = useState(false);
    const [selected, setSelected] = useState(user.roles);
    const ref = useRef(null);

    useEffect(() => {
        if (!open) return;
        const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
        document.addEventListener("mousedown", close);
        return () => document.removeEventListener("mousedown", close);
    }, [open]);

    const toggle = (name) => setSelected((s) => (s.includes(name) ? s.filter((r) => r !== name) : [...s, name]));
    const changed = selected.length !== user.roles.length || selected.some((r) => !user.roles.includes(r));

    return (
        <div className="relative" ref={ref}>
            <button onClick={() => { setSelected(user.roles); setOpen((v) => !v); }} className="flex flex-wrap items-center gap-1 rounded-md p-0.5 hover:bg-accent" aria-haspopup="dialog" aria-expanded={open} title="Edit roles">
                {user.roles.length ? user.roles.map((r) => (
                    <span key={r} className={`badge ${r === "admin" ? "badge-primary" : "badge-neutral"}`}>{r}</span>
                )) : <span className="badge badge-neutral">no role</span>}
            </button>
            {open && (
                <div className="panel absolute left-0 z-30 mt-1 w-64 p-2" role="dialog" aria-label={`Roles for ${user.email}`}>
                    {roles.map((role) => (
                        <label key={role.name} className="flex cursor-pointer items-start gap-2.5 rounded-md p-2 hover:bg-accent">
                            <input type="checkbox" className="mt-0.5 accent-[var(--primary)]" checked={selected.includes(role.name)} onChange={() => toggle(role.name)} />
                            <span>
                                <span className="block text-sm font-medium capitalize">{role.name}</span>
                                {role.description && <span className="block text-[11px] leading-snug text-muted-foreground">{role.description}</span>}
                            </span>
                        </label>
                    ))}
                    {disabledReason && <p className="px-2 pt-1 text-[11px] text-warning">{disabledReason}</p>}
                    <div className="mt-2 flex justify-end gap-2 border-t border-border pt-2">
                        <button className="btn btn-ghost btn-sm" onClick={() => { setSelected(user.roles); setOpen(false); }}>Cancel</button>
                        <button className="btn btn-primary btn-sm" disabled={!changed || selected.length === 0}
                            onClick={async () => { if (await onSave(selected)) setOpen(false); }}>
                            Save roles
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}

function ActionsMenu({ user, isSelf, onAction }) {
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

    const items = [
        { id: "reset", label: "Create password reset link", icon: KeyRound },
        { id: "sessions", label: "Sign out everywhere", icon: LogOut },
        user.isActive
            ? { id: "disable", label: "Disable account", icon: UserX, danger: true, hidden: isSelf }
            : { id: "enable", label: "Enable account", icon: UserCheck },
        { id: "delete", label: "Delete user", icon: Trash2, danger: true, hidden: isSelf },
    ].filter((i) => !i.hidden);

    return (
        <div className="relative" ref={ref}>
            <button className="btn btn-ghost btn-icon" onClick={() => setOpen((v) => !v)} aria-label={`Actions for ${user.email}`} aria-haspopup="menu" aria-expanded={open}>
                <MoreHorizontal />
            </button>
            {open && (
                <div role="menu" className="panel absolute right-0 z-30 mt-1 w-56 p-1.5">
                    {items.map(({ id, label, icon: Icon, danger }) => (
                        <button key={id} role="menuitem" onClick={() => { setOpen(false); onAction(id); }} className={`nav-link w-full ${danger ? "hover:!text-destructive" : ""}`}>
                            <Icon /> {label}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}

export function AdminUsersPage() {
    const { apiFetch, currentUser } = useAuth();
    const confirm = useConfirm();
    const { toast } = useToast();
    const [data, setData] = useState({ users: [], roles: [] });
    const [loading, setLoading] = useState(true);
    const [query, setQuery] = useState("");
    const [statusFilter, setStatusFilter] = useState("all");
    const [resetLink, setResetLink] = useState(null);
    const [copied, setCopied] = useState(false);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            setData(await apiFetch("/api/admin/users"));
        } catch (err) {
            toast({ type: "error", title: "Couldn't load users", description: err.message });
        } finally {
            setLoading(false);
        }
    }, [apiFetch, toast]);

    useEffect(() => { load(); }, [load]);

    const replaceUser = (u) => setData((d) => ({ ...d, users: d.users.map((x) => (x.id === u.id ? u : x)) }));

    const users = useMemo(() => {
        const q = query.trim().toLowerCase();
        return data.users.filter((u) => {
            if (statusFilter === "active" && !u.isActive) return false;
            if (statusFilter === "disabled" && u.isActive) return false;
            if (statusFilter === "admins" && !u.roles.includes("admin")) return false;
            return !q || [u.email, u.username, u.displayName].some((v) => v?.toLowerCase().includes(q));
        });
    }, [data.users, query, statusFilter]);

    const counts = useMemo(() => ({
        total: data.users.length,
        active: data.users.filter((u) => u.isActive).length,
        admins: data.users.filter((u) => u.roles.includes("admin")).length,
        twoFA: data.users.filter((u) => u.twoFactorEnabled).length,
    }), [data.users]);

    const saveRoles = async (user, roles) => {
        try {
            replaceUser(await apiFetch(`/api/admin/users/${user.id}/roles`, { method: "PUT", body: JSON.stringify({ roles }) }));
            toast({ type: "success", title: "Roles updated", description: `${user.email}: ${roles.join(", ")}. Takes effect on their next token refresh.` });
            return true;
        } catch (err) {
            toast({ type: "error", title: "Couldn't update roles", description: err.message });
            return false;
        }
    };

    const onAction = async (user, action) => {
        try {
            if (action === "reset") {
                const res = await apiFetch(`/api/admin/users/${user.id}/reset-link`, { method: "POST" });
                setCopied(false);
                setResetLink({ email: user.email, ...res });
            } else if (action === "sessions") {
                if (!(await confirm({ title: `Sign ${user.email} out everywhere?`, message: "All their active sessions are revoked. They stay signed in until their current access token expires (max 15 minutes).", confirmLabel: "Sign out" }))) return;
                await apiFetch(`/api/admin/users/${user.id}/revoke-sessions`, { method: "POST" });
                toast({ type: "success", title: "Sessions revoked", description: user.email });
            } else if (action === "disable" || action === "enable") {
                const enable = action === "enable";
                if (!enable && !(await confirm({ title: `Disable ${user.email}?`, message: "They'll be signed out and won't be able to log in until re-enabled. Their data is kept.", confirmLabel: "Disable account", danger: true }))) return;
                replaceUser(await apiFetch(`/api/admin/users/${user.id}`, { method: "PATCH", body: JSON.stringify({ isActive: enable }) }));
                toast({ type: "success", title: enable ? "Account enabled" : "Account disabled", description: user.email });
            } else if (action === "delete") {
                if (!(await confirm({ title: `Delete ${user.email}?`, message: `This permanently deletes the account and all ${user.tradeCount} of their trades. This can't be undone.`, confirmLabel: "Delete user", danger: true }))) return;
                await apiFetch(`/api/admin/users/${user.id}`, { method: "DELETE" });
                setData((d) => ({ ...d, users: d.users.filter((x) => x.id !== user.id) }));
                toast({ type: "success", title: "User deleted", description: user.email });
            }
        } catch (err) {
            toast({ type: "error", title: "Action failed", description: err.message });
        }
    };

    return (
        <div>
            <PageHeader
                eyebrow={<><ShieldCheck className="h-3.5 w-3.5 text-primary" /> Administration</>}
                title="User management"
                description="Manage accounts, roles and access."
                actions={<button onClick={load} className="btn btn-secondary" disabled={loading}><RefreshCw className={loading ? "animate-spin" : ""} /> Refresh</button>}
            />

            <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                <StatCard accent label="Users" icon={Users} value={counts.total} hint={`${counts.active} active`} />
                <StatCard label="Disabled" icon={ShieldOff} tone={counts.total - counts.active ? "warning" : "default"} value={counts.total - counts.active} hint="Can't sign in" />
                <StatCard label="Admins" icon={Shield} tone="primary" value={counts.admins} hint="Full access" />
                <StatCard label="2FA enabled" icon={Lock} value={counts.total ? `${Math.round((counts.twoFA / counts.total) * 100)}%` : "—"} hint={`${counts.twoFA} of ${counts.total} users`} />
            </div>

            {resetLink && (
                <div className="panel mb-6 border-primary/40 p-5">
                    <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                            <div className="flex items-center gap-2 text-sm font-semibold"><KeyRound className="h-4 w-4 text-primary" /> Password reset link for {resetLink.email}</div>
                            <p className="mt-1 text-xs text-muted-foreground">
                                {resetLink.emailed ? "We also emailed it to the user. " : "Email isn't configured, so send this link to the user yourself. "}
                                It works once and expires {new Date(resetLink.expiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.
                            </p>
                        </div>
                        <button className="btn btn-ghost btn-icon" onClick={() => setResetLink(null)} aria-label="Dismiss">✕</button>
                    </div>
                    <div className="mt-3 flex gap-2">
                        <input readOnly value={resetLink.resetUrl} className="field num !h-9 flex-1 text-xs" onFocus={(e) => e.target.select()} aria-label="Reset link" />
                        <button className="btn btn-primary btn-sm !h-9" onClick={() => { navigator.clipboard?.writeText(resetLink.resetUrl); setCopied(true); }}>
                            {copied ? <><Check /> Copied</> : <><Copy /> Copy</>}
                        </button>
                    </div>
                </div>
            )}

            <section className="panel">
                <div className="flex flex-col gap-3 border-b border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex rounded-lg border border-border bg-muted p-1" role="radiogroup" aria-label="Filter users">
                        {[["all", "All"], ["active", "Active"], ["disabled", "Disabled"], ["admins", "Admins"]].map(([id, label]) => (
                            <button key={id} role="radio" aria-checked={statusFilter === id} onClick={() => setStatusFilter(id)}
                                className={`h-7 rounded-md px-3 text-xs font-semibold ${statusFilter === id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
                                {label}
                            </button>
                        ))}
                    </div>
                    <label className="field !h-9 sm:max-w-xs">
                        <Search />
                        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search email, username, name…" aria-label="Search users" />
                    </label>
                </div>

                {loading && !data.users.length ? (
                    <div className="flex justify-center py-16"><Spinner /></div>
                ) : users.length === 0 ? (
                    <EmptyState icon={Users} title="No users found" description="Try a different search or filter." />
                ) : (
                    <div className="overflow-x-auto pb-32 -mb-32 lg:overflow-visible lg:pb-0 lg:mb-0">
                        <table className="data-table w-full text-sm">
                            <thead>
                                <tr className="text-left">
                                    <th className="py-3 pl-5 pr-3">User</th>
                                    <th className="px-3 py-3">Roles</th>
                                    <th className="px-3 py-3">Status</th>
                                    <th className="hidden px-3 py-3 text-right md:table-cell">Trades</th>
                                    <th className="hidden px-3 py-3 lg:table-cell">Last sign-in</th>
                                    <th className="hidden px-3 py-3 lg:table-cell">Joined</th>
                                    <th className="py-3 pl-3 pr-5 text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {users.map((u) => {
                                    const isSelf = u.id === currentUser?.id;
                                    return (
                                        <tr key={u.id} className={`border-t border-border ${u.isActive ? "" : "opacity-60"}`}>
                                            <td className="py-3 pl-5 pr-3">
                                                <div className="flex items-center gap-3">
                                                    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-xs font-semibold uppercase text-primary">
                                                        {(u.displayName || u.email).slice(0, 1)}
                                                    </span>
                                                    <div className="min-w-0">
                                                        <div className="flex items-center gap-1.5 truncate font-medium">
                                                            {u.displayName || u.username || u.email.split("@")[0]}
                                                            {isSelf && <span className="badge badge-neutral !h-5">you</span>}
                                                            {u.twoFactorEnabled && <Lock className="h-3 w-3 text-success" aria-label="2FA enabled" />}
                                                        </div>
                                                        <div className="truncate text-xs text-muted-foreground">{u.email}{u.username ? ` · @${u.username}` : ""}</div>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="px-3 py-3">
                                                <RoleEditor user={u} roles={data.roles} onSave={(roles) => saveRoles(u, roles)}
                                                    disabledReason={isSelf ? "You can't remove your own admin role." : undefined} />
                                            </td>
                                            <td className="px-3 py-3">
                                                <span className={`badge ${u.isActive ? "badge-success" : "badge-danger"}`}>{u.isActive ? "Active" : "Disabled"}</span>
                                            </td>
                                            <td className="num hidden px-3 py-3 text-right md:table-cell">{u.tradeCount}</td>
                                            <td className="hidden px-3 py-3 text-xs text-muted-foreground lg:table-cell" title={u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : ""}>{timeAgo(u.lastLoginAt)}</td>
                                            <td className="hidden px-3 py-3 text-xs text-muted-foreground lg:table-cell">{new Date(u.createdAt).toLocaleDateString()}</td>
                                            <td className="py-3 pl-3 pr-5 text-right">
                                                <div className="flex justify-end"><ActionsMenu user={u} isSelf={isSelf} onAction={(a) => onAction(u, a)} /></div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>
        </div>
    );
}

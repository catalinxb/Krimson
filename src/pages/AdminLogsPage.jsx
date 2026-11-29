import { useEffect, useMemo, useState } from "react";
import { ShieldCheck, AlertTriangle, ListChecks, RefreshCw, Users, Activity, Search, ShieldAlert } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";
import { useTrades } from "../context/TradeContext";
import { useAuth } from "../context/AuthContext";
import { PageHeader, Panel, StatCard, EmptyState, Spinner } from "../components/kit";

function statusBadge(status) {
    const s = String(status || "").toLowerCase();
    if (s === "success") return "badge-success";
    if (s === "failure" || s === "failed" || s === "error" || s === "denied") return "badge-danger";
    return "badge-neutral";
}

export function AdminLogsPage() {
    const { loadAuditOverview, serverNotice } = useTrades();
    const { hasRole } = useAuth();
    const isAdmin = hasRole("admin");

    const [loading, setLoading] = useState(true);
    const [overview, setOverview] = useState({ logs: [], observations: [] });
    const [query, setQuery] = useState("");
    const [reloadKey, setReloadKey] = useState(0);

    useEffect(() => {
        if (!isAdmin) { setLoading(false); return; }
        let cancelled = false;
        setLoading(true);
        loadAuditOverview(200)
            .then((data) => { if (!cancelled) setOverview(data || { logs: [], observations: [] }); })
            .finally(() => { if (!cancelled) setLoading(false); });
        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isAdmin, reloadKey]);

    const filteredLogs = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return overview.logs;
        return overview.logs.filter((log) =>
            [log.user?.email, log.action, log.status, log.resource, log.details].some((v) => String(v || "").toLowerCase().includes(q))
        );
    }, [overview.logs, query]);

    const failures = overview.logs.filter((l) => statusBadge(l.status) === "badge-danger").length;

    if (!isAdmin) {
        return (
            <div className="panel">
                <EmptyState icon={ShieldAlert} title="Access denied" description="You need the admin role to view audit logs." />
            </div>
        );
    }

    return (
        <div>
            <PageHeader
                eyebrow={<><ShieldCheck className="h-3.5 w-3.5 text-primary" /> Administration</>}
                title="Audit overview"
                description="Review recent account activity and users flagged by the anomaly detector."
                actions={
                    <button onClick={() => setReloadKey((k) => k + 1)} className="btn btn-secondary" disabled={loading}>
                        <RefreshCw className={loading ? "animate-spin" : ""} /> Refresh
                    </button>
                }
            />

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6">
                <StatCard accent label="Audit events" icon={ListChecks} value={overview.logs.length} hint="Most recent 200" />
                <StatCard label="Failures" icon={AlertTriangle} tone={failures ? "danger" : "default"} value={failures} hint="Failed or denied actions" />
                <StatCard label="Flagged users" icon={Users} tone={overview.observations.length ? "warning" : "default"} value={overview.observations.length} hint="Suspicious activity" />
                <StatCard label="Status" icon={Activity} tone="success" value={loading ? "…" : "Live"} hint={serverNotice} />
            </div>

            <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.8fr)]">
                <Panel title="Suspicious users" description="Potential observation targets" icon={ShieldAlert}>
                    {loading ? (
                        <div className="flex justify-center py-8"><Spinner /></div>
                    ) : overview.observations.length === 0 ? (
                        <EmptyState icon={ShieldCheck} title="All clear" description="No suspicious users detected in recent activity." />
                    ) : (
                        <div className="space-y-3">
                            {overview.observations.map((item) => (
                                <div key={`${item.userId}-${item.lastActivity}`} className="rounded-xl border border-border bg-surface p-4">
                                    <div className="flex items-start justify-between gap-4">
                                        <div className="min-w-0">
                                            <div className="text-sm font-semibold truncate">{item.email || `User #${item.userId}`}</div>
                                            <div className="text-xs text-muted-foreground">Last seen {new Date(item.lastActivity).toLocaleString()}</div>
                                        </div>
                                        <span className="badge badge-danger">Risk {item.reasons.length}</span>
                                    </div>
                                    <ul className="mt-3 space-y-1.5">
                                        {item.reasons.map((reason) => (
                                            <li key={reason} className="flex items-start gap-2 text-xs text-muted-foreground">
                                                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" /> {reason}
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            ))}
                        </div>
                    )}
                </Panel>

                <section className="panel overflow-hidden">
                    <div className="flex flex-col gap-3 border-b border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                            <h2 className="text-base font-semibold">Latest audit logs</h2>
                            <p className="text-xs text-muted-foreground mt-0.5">{filteredLogs.length} event{filteredLogs.length === 1 ? "" : "s"}</p>
                        </div>
                        <div className="field !h-9 sm:max-w-[240px]">
                            <Search />
                            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter by user, action…" aria-label="Filter logs" />
                        </div>
                    </div>
                    <div className="max-h-[640px] overflow-auto">
                        <Table className="data-table">
                            <TableHeader className="sticky top-0 z-10">
                                <TableRow className="hover:bg-transparent">
                                    <TableHead className="pl-5">User</TableHead>
                                    <TableHead>Action</TableHead>
                                    <TableHead>Status</TableHead>
                                    <TableHead className="hidden lg:table-cell">Resource</TableHead>
                                    <TableHead className="text-right pr-5">Time</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {loading ? (
                                    <TableRow><TableCell colSpan={5} className="py-10 text-center"><Spinner /></TableCell></TableRow>
                                ) : filteredLogs.length === 0 ? (
                                    <TableRow><TableCell colSpan={5} className="py-10 text-center text-sm text-muted-foreground">No audit logs found.</TableCell></TableRow>
                                ) : (
                                    filteredLogs.map((log) => (
                                        <TableRow key={log.id} className="border-border">
                                            <TableCell className="pl-5 max-w-[200px] truncate text-sm">{log.user?.email || <span className="text-subtle-foreground">anonymous</span>}</TableCell>
                                            <TableCell><code className="num text-xs">{log.action}</code></TableCell>
                                            <TableCell><span className={`badge ${statusBadge(log.status)}`}>{log.status}</span></TableCell>
                                            <TableCell className="hidden lg:table-cell text-xs text-muted-foreground">{log.resource}</TableCell>
                                            <TableCell className="text-right pr-5 text-xs text-muted-foreground whitespace-nowrap">{new Date(log.createdAt).toLocaleString()}</TableCell>
                                        </TableRow>
                                    ))
                                )}
                            </TableBody>
                        </Table>
                    </div>
                </section>
            </div>
        </div>
    );
}

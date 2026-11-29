import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import {
    Plus, Edit2, Trash2, Eye, TrendingUp, TrendingDown, BarChart3, Activity, Target, WifiOff, Inbox, Wallet,
    Upload, Download, Sparkles,
    Search, SlidersHorizontal, X, ArrowUpDown, ArrowUp, ArrowDown, MessageSquareText, Image as ImageIcon, ChevronLeft, ChevronRight, RefreshCw,
} from "lucide-react";
import { motion as Motion, AnimatePresence } from "framer-motion";
import { XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, AreaChart, Area, ReferenceLine } from "recharts";
import { useCookieTracker } from "../hooks/UseCookieTracker";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";
import { TradeDialog } from "../components/TradeDialog";
import { ImportDialog } from "../components/ImportDialog";
import { RiskPanel } from "../components/RiskPanel";
import { tradesToCsv, downloadFile } from "../lib/csv";
import { useTrades } from "../context/TradeContext";
import { useConfirm, useToast } from "../components/feedback";
import { getAdjustedPnl, computeTradeStats, formatMoney, formatR, formatPct, getRMultiple, CHART_COLORS, SESSIONS, labelOf } from "../lib/tradeUtils";
import { PageHeader, Panel, StatCard, StatusBadge, DirectionBadge, EmptyState, Spinner, chartTooltipStyle, chartAxisProps } from "../components/kit";

const PAGE_SIZE = 15;
const EMPTY_FILTERS = { q: "", status: "", direction: "", setup: "", session: "", from: "", to: "" };

function formatDate(value) {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return { date: "—", time: "" };
    return { date: d.toLocaleDateString(), time: d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) };
}

function SortHeader({ label, field, sort, onSort, className = "" }) {
    const active = sort.field === field;
    const Icon = !active ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
    return (
        <TableHead className={className} aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
            <button type="button" onClick={() => onSort(field)} className={`inline-flex items-center gap-1 uppercase tracking-[0.1em] hover:text-foreground ${active ? "text-foreground" : ""}`}>
                {label} <Icon className="h-3 w-3" />
            </button>
        </TableHead>
    );
}

function FilterSelect({ label, value, onChange, children }) {
    return (
        <label className="field !h-9 !w-auto min-w-0 gap-1.5 !px-2.5 text-xs">
            <span className="shrink-0 text-subtle-foreground">{label}</span>
            <select value={value} onChange={(e) => onChange(e.target.value)} className="!text-xs font-medium">
                {children}
            </select>
        </label>
    );
}

export function MasterTablePage() {
    const navigate = useNavigate();
    const confirm = useConfirm();
    const { toast } = useToast();
    const { showCharts, saveShowCharts } = useCookieTracker();
    const { trades, isLoading, addTrade, editTrade, deleteTrade, isOnline, profile, serverNotice, currentUser, refreshTrades, queuedOperations, loadDemoTrades } = useTrades();
    const [importOpen, setImportOpen] = useState(false);
    const [loadingDemo, setLoadingDemo] = useState(false);

    const exportCsv = () => {
        const list = filtered.length ? filtered : trades;
        downloadFile(`krimson-trades-${new Date().toISOString().slice(0, 10)}.csv`, tradesToCsv(list, profile));
        toast({ type: "success", title: `Exported ${list.length} trade${list.length === 1 ? "" : "s"}`, description: filtered.length !== trades.length ? "Only the trades matching your filters" : undefined });
    };

    const handleLoadDemo = async () => {
        setLoadingDemo(true);
        try {
            const added = await loadDemoTrades();
            toast({ type: "success", title: `Loaded ${added} demo trades`, description: "Delete them any time from the trade log." });
        } catch (err) {
            toast({ type: "error", title: "Couldn't load demo trades", description: err.message });
        } finally {
            setLoadingDemo(false);
        }
    };

    const [isDialogOpen, setIsDialogOpen] = useState(false);
    const [editingTrade, setEditingTrade] = useState(null);
    const [filters, setFilters] = useState(EMPTY_FILTERS);
    const [showFilters, setShowFilters] = useState(false);
    const [sort, setSort] = useState({ field: "startDate", dir: "desc" });
    const [page, setPage] = useState(1);

    const stats = useMemo(() => computeTradeStats(trades, profile), [trades, profile]);
    const setups = useMemo(() => [...new Set(trades.map((t) => t.setup).filter(Boolean))].sort(), [trades]);

    const filtered = useMemo(() => {
        const q = filters.q.trim().toLowerCase();
        const from = filters.from ? new Date(filters.from + "T00:00:00") : null;
        const to = filters.to ? new Date(filters.to + "T23:59:59") : null;
        const list = trades.filter((t) => {
            if (filters.status && t.status !== filters.status) return false;
            if (filters.direction && t.direction !== filters.direction) return false;
            if (filters.setup && t.setup !== filters.setup) return false;
            if (filters.session && t.session !== filters.session) return false;
            const d = new Date(t.startDate);
            if (from && d < from) return false;
            if (to && d > to) return false;
            if (q) {
                const hay = [t.asset, t.setup, t.review, ...(t.mistakes || [])].filter(Boolean).join(" ").toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });
        const value = (t) => {
            switch (sort.field) {
                case "asset": return t.asset?.toLowerCase() || "";
                case "pnl": return getAdjustedPnl(t, profile);
                case "r": return getRMultiple(t) ?? -Infinity;
                case "pips": return t.pips ?? -Infinity;
                default: return new Date(t.startDate).getTime();
            }
        };
        return [...list].sort((a, b) => {
            const va = value(a);
            const vb = value(b);
            const cmp = typeof va === "string" ? va.localeCompare(vb) : va - vb;
            return sort.dir === "asc" ? cmp : -cmp;
        });
    }, [trades, filters, sort, profile]);

    const filteredStats = useMemo(() => {
        const pnl = filtered.reduce((s, t) => s + getAdjustedPnl(t, profile), 0);
        const w = filtered.filter((t) => t.status === "winner").length;
        const l = filtered.filter((t) => t.status === "loser").length;
        return { pnl, winRate: w + l ? (w / (w + l)) * 100 : 0 };
    }, [filtered, profile]);

    const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const currentPage = Math.min(page, pageCount);
    const pageRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

    const activeFilterCount = Object.entries(filters).filter(([k, v]) => k !== "q" && v).length;
    const setFilter = (key) => (value) => { setFilters((f) => ({ ...f, [key]: value })); setPage(1); };
    const onSort = (field) => { setSort((s) => (s.field === field ? { field, dir: s.dir === "asc" ? "desc" : "asc" } : { field, dir: field === "asset" ? "asc" : "desc" })); setPage(1); };

    const handleDeleteTrade = async (trade) => {
        const ok = await confirm({
            title: `Delete ${trade.asset} trade?`,
            message: "This permanently removes the trade, its notes and screenshots.",
            confirmLabel: "Delete trade",
            danger: true,
        });
        if (!ok) return;
        try {
            await deleteTrade(trade.id);
            toast({ type: "success", title: "Trade deleted" });
        } catch (err) {
            toast({ type: "error", title: "Couldn't delete trade", description: err.message });
        }
    };

    const openEditDialog = (trade) => { setEditingTrade(trade); setIsDialogOpen(true); };
    const openAddDialog = () => { setEditingTrade(null); setIsDialogOpen(true); };

    const handleSave = async (trade) => {
        if (editingTrade) {
            await editTrade(trade);
            toast({ type: "success", title: "Trade updated", description: trade.asset });
        } else {
            await addTrade(trade);
            toast({ type: "success", title: "Trade logged", description: isOnline ? trade.asset : `${trade.asset} - will sync when you're back online` });
        }
        setIsDialogOpen(false);
    };

    const greetingName = currentUser?.profile?.displayName || currentUser?.username;
    const pnlTone = stats.totalPnL > 0 ? "success" : stats.totalPnL < 0 ? "danger" : "default";

    return (
        <div className="relative">
            <PageHeader
                eyebrow={<><span className="live-dot" /> {isOnline ? (queuedOperations ? `Syncing ${queuedOperations} change${queuedOperations === 1 ? "" : "s"}` : "Connected") : "Offline mode"}</>}
                title="Trading Terminal"
                description={greetingName ? `Welcome back, ${greetingName}. Here's your book at a glance.` : "Execute, track and review every trade."}
                actions={
                    <>
                        <button onClick={() => refreshTrades()} className="btn btn-ghost btn-icon" aria-label="Refresh trades" title="Refresh" disabled={isLoading}>
                            <RefreshCw className={isLoading ? "animate-spin" : ""} />
                        </button>
                        <button onClick={() => saveShowCharts(!showCharts)} className={`btn ${showCharts ? "btn-outline-primary" : "btn-secondary"}`} aria-pressed={showCharts}>
                            <BarChart3 /> Charts
                        </button>
                        <button onClick={() => setImportOpen(true)} className="btn btn-secondary" title="Import trades from CSV">
                            <Upload /> <span className="hidden sm:inline">Import</span>
                        </button>
                        <button onClick={exportCsv} className="btn btn-secondary" disabled={!trades.length} title="Export trades to CSV">
                            <Download /> <span className="hidden sm:inline">Export</span>
                        </button>
                        <button onClick={openAddDialog} className="btn btn-primary">
                            <Plus /> <span>New Trade</span>
                        </button>
                    </>
                }
            />

            <RiskPanel trades={trades} profile={profile} />

            {/* KPIs - always the whole book */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4 mb-6">
                <div className="col-span-2 lg:col-span-1">
                    <StatCard accent label={stats.balance != null ? "Account balance" : "Net P&L"} icon={Wallet} tone={pnlTone}
                        value={stats.balance != null ? formatMoney(stats.balance) : formatMoney(stats.totalPnL, { sign: true })}
                        hint={stats.balance != null
                            ? `${formatMoney(stats.totalPnL, { sign: true })} (${formatPct(stats.returnPct, { sign: true })}) since start`
                            : `${stats.total} trades · fees ${formatMoney(stats.totalFees)}`} />
                </div>
                <StatCard label="Win rate" icon={Target} value={`${stats.winRate.toFixed(1)}%`} hint={`${stats.winners}W · ${stats.losers}L · ${stats.breakeven}BE`} />
                <StatCard label="Expectancy" icon={TrendingUp} tone={stats.expectancy >= 0 ? "success" : "danger"} value={formatMoney(stats.expectancy, { sign: true })} hint="Average P&L per trade" />
                <StatCard label="Avg R" icon={Activity} tone={stats.avgR == null ? "default" : stats.avgR >= 0 ? "success" : "danger"} value={formatR(stats.avgR)}
                    hint={stats.rCount ? `${stats.rCount} trades with a stop` : "Add stop losses to track R"} />
                <StatCard label="Max drawdown" icon={TrendingDown} tone={stats.maxDrawdown < 0 ? "danger" : "default"} value={formatMoney(stats.maxDrawdown)}
                    hint={stats.maxDrawdownPct != null ? `${formatPct(stats.maxDrawdownPct)} of account` : "Peak-to-trough equity"} />
            </div>

            <AnimatePresence initial={false}>
                {showCharts && (
                    <Motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.25 }} className="overflow-hidden">
                        <Panel title="Equity curve" description="Cumulative P&L, oldest to newest" icon={Activity} className="mb-6"
                            actions={<button className="btn btn-ghost btn-sm" onClick={() => navigate("/vault")}>Full analytics →</button>}>
                            {stats.equityCurve.length > 1 ? (
                                <ResponsiveContainer width="100%" height={240}>
                                    <AreaChart data={stats.equityCurve} margin={{ left: -6, right: 8, top: 8 }}>
                                        <defs>
                                            <linearGradient id="equityFill" x1="0" y1="0" x2="0" y2="1">
                                                <stop offset="0%" stopColor={CHART_COLORS.crimson} stopOpacity={0.3} />
                                                <stop offset="100%" stopColor={CHART_COLORS.crimson} stopOpacity={0} />
                                            </linearGradient>
                                        </defs>
                                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                                        <XAxis dataKey="label" {...chartAxisProps} minTickGap={32} />
                                        <YAxis {...chartAxisProps} tickFormatter={(v) => formatMoney(v, { compact: true })} width={70} />
                                        <ReferenceLine y={0} stroke="var(--border-strong)" />
                                        <Tooltip contentStyle={chartTooltipStyle} formatter={(v) => [formatMoney(v), "Equity"]} labelFormatter={(l, p) => `${l} · ${p?.[0]?.payload?.asset || ""}`} />
                                        <Area type="monotone" dataKey="equity" stroke={CHART_COLORS.crimson} strokeWidth={2} fill="url(#equityFill)" activeDot={{ r: 4 }} />
                                    </AreaChart>
                                </ResponsiveContainer>
                            ) : (
                                <EmptyState title="Not enough data" description="Log at least two trades to see your equity curve." />
                            )}
                        </Panel>
                    </Motion.div>
                )}
            </AnimatePresence>

            {/* Trade log */}
            <section className="panel overflow-hidden">
                <div className="flex flex-col gap-3 border-b border-border px-5 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h2 className="text-base font-semibold">Trade log</h2>
                            <p className="text-xs text-muted-foreground mt-0.5">
                                {filtered.length === trades.length
                                    ? `${trades.length} trade${trades.length === 1 ? "" : "s"}`
                                    : <>{filtered.length} of {trades.length} trades · <span className={filteredStats.pnl >= 0 ? "text-success" : "text-destructive"}>{formatMoney(filteredStats.pnl, { sign: true })}</span> · {filteredStats.winRate.toFixed(0)}% win rate</>}
                            </p>
                        </div>
                        <div className="flex flex-1 items-center justify-end gap-2">
                            <label className="field !h-9 max-w-xs flex-1">
                                <Search />
                                <input value={filters.q} onChange={(e) => setFilter("q")(e.target.value)} placeholder="Search asset, setup, notes…" aria-label="Search trades" />
                                {filters.q && <button type="button" onClick={() => setFilter("q")("")} aria-label="Clear search"><X className="h-3.5 w-3.5 text-subtle-foreground" /></button>}
                            </label>
                            <button onClick={() => setShowFilters((v) => !v)} className={`btn btn-sm ${showFilters || activeFilterCount ? "btn-outline-primary" : "btn-secondary"}`} aria-expanded={showFilters}>
                                <SlidersHorizontal /> Filters{activeFilterCount ? ` (${activeFilterCount})` : ""}
                            </button>
                            {isLoading && <Spinner className="h-4 w-4" />}
                        </div>
                    </div>
                    {showFilters && (
                        <div className="flex flex-wrap items-center gap-2">
                            <FilterSelect label="Outcome" value={filters.status} onChange={setFilter("status")}>
                                <option value="">All</option><option value="winner">Winners</option><option value="loser">Losers</option><option value="breakeven">Breakeven</option>
                            </FilterSelect>
                            <FilterSelect label="Direction" value={filters.direction} onChange={setFilter("direction")}>
                                <option value="">All</option><option value="long">Long</option><option value="short">Short</option>
                            </FilterSelect>
                            <FilterSelect label="Setup" value={filters.setup} onChange={setFilter("setup")}>
                                <option value="">All</option>{setups.map((s) => <option key={s} value={s}>{s}</option>)}
                            </FilterSelect>
                            <FilterSelect label="Session" value={filters.session} onChange={setFilter("session")}>
                                <option value="">All</option>{SESSIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                            </FilterSelect>
                            <label className="field !h-9 !w-auto gap-1.5 !px-2.5 text-xs">
                                <span className="text-subtle-foreground">From</span>
                                <input type="date" value={filters.from} onChange={(e) => setFilter("from")(e.target.value)} className="!text-xs" aria-label="From date" />
                            </label>
                            <label className="field !h-9 !w-auto gap-1.5 !px-2.5 text-xs">
                                <span className="text-subtle-foreground">To</span>
                                <input type="date" value={filters.to} onChange={(e) => setFilter("to")(e.target.value)} className="!text-xs" aria-label="To date" />
                            </label>
                            {(activeFilterCount > 0 || filters.q) && (
                                <button onClick={() => { setFilters(EMPTY_FILTERS); setPage(1); }} className="btn btn-ghost btn-sm"><X /> Clear all</button>
                            )}
                        </div>
                    )}
                </div>

                {trades.length === 0 && !isLoading ? (
                    <EmptyState icon={Inbox} title="No trades yet" description="Log your first trade, import your broker history, or explore with demo data."
                        action={
                            <div className="flex flex-wrap justify-center gap-2">
                                <button onClick={openAddDialog} className="btn btn-primary btn-sm"><Plus /> Add a trade</button>
                                <button onClick={() => setImportOpen(true)} className="btn btn-secondary btn-sm"><Upload /> Import CSV</button>
                                {currentUser && (
                                    <button onClick={handleLoadDemo} className="btn btn-ghost btn-sm" disabled={loadingDemo}>
                                        {loadingDemo ? <Spinner className="h-4 w-4" /> : <Sparkles />} Load demo trades
                                    </button>
                                )}
                            </div>
                        } />
                ) : filtered.length === 0 ? (
                    <EmptyState icon={Search} title="No matching trades" description="Try a different search or clear your filters."
                        action={<button onClick={() => { setFilters(EMPTY_FILTERS); setPage(1); }} className="btn btn-secondary btn-sm">Clear filters</button>} />
                ) : (
                    <Table className="data-table">
                        <TableHeader>
                            <TableRow className="border-border hover:bg-transparent">
                                <SortHeader label="Asset" field="asset" sort={sort} onSort={onSort} className="pl-5" />
                                <TableHead>Direction</TableHead>
                                <SortHeader label="Opened" field="startDate" sort={sort} onSort={onSort} className="hidden sm:table-cell" />
                                <SortHeader label="Pips" field="pips" sort={sort} onSort={onSort} className="hidden lg:table-cell text-right" />
                                <SortHeader label="R" field="r" sort={sort} onSort={onSort} className="hidden md:table-cell text-right" />
                                <SortHeader label="P&L" field="pnl" sort={sort} onSort={onSort} className="text-right" />
                                <TableHead className="hidden sm:table-cell">Status</TableHead>
                                <TableHead className="hidden xl:table-cell">Context</TableHead>
                                <TableHead className="text-right pr-5">Actions</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {pageRows.map((trade) => {
                                const pnl = getAdjustedPnl(trade, profile);
                                const r = getRMultiple(trade);
                                const opened = formatDate(trade.startDate);
                                return (
                                    <TableRow key={trade.id} className="border-b border-border cursor-pointer" onClick={() => navigate(`/trade/${trade.id}`)}>
                                        <TableCell className="pl-5 py-3">
                                            <div className="font-semibold">{trade.asset}</div>
                                            <div className="flex items-center gap-2 text-[11px] text-subtle-foreground">
                                                {String(trade.id).startsWith("local-") ? <span className="text-warning">Pending sync</span> : trade.setup || null}
                                                {trade.noteCount > 0 && <span className="inline-flex items-center gap-0.5" title={`${trade.noteCount} notes`}><MessageSquareText className="h-3 w-3" />{trade.noteCount}</span>}
                                                {trade.imageCount > 0 && <span className="inline-flex items-center gap-0.5" title={`${trade.imageCount} screenshots`}><ImageIcon className="h-3 w-3" />{trade.imageCount}</span>}
                                            </div>
                                        </TableCell>
                                        <TableCell><DirectionBadge direction={trade.direction} /></TableCell>
                                        <TableCell className="hidden sm:table-cell text-xs">
                                            <div>{opened.date}</div>
                                            <div className="text-subtle-foreground">{opened.time}</div>
                                        </TableCell>
                                        <TableCell className="num hidden lg:table-cell text-right text-sm">
                                            {trade.pips != null ? `${trade.pips > 0 ? "+" : ""}${trade.pips}` : "—"}
                                        </TableCell>
                                        <TableCell className={`num hidden md:table-cell text-right text-sm ${r == null ? "text-subtle-foreground" : r >= 0 ? "text-success" : "text-destructive"}`}>{formatR(r)}</TableCell>
                                        <TableCell className="text-right">
                                            <div className={`num text-sm font-semibold ${pnl > 0 ? "text-success" : pnl < 0 ? "text-destructive" : "text-muted-foreground"}`}>{formatMoney(pnl, { sign: true })}</div>
                                            <div className="num text-[11px] text-subtle-foreground">{trade.pnlPercent > 0 ? "+" : ""}{Number(trade.pnlPercent || 0).toFixed(2)}%</div>
                                        </TableCell>
                                        <TableCell className="hidden sm:table-cell"><StatusBadge status={trade.status} /></TableCell>
                                        <TableCell className="hidden xl:table-cell text-xs text-muted-foreground max-w-[220px]">
                                            <div className="truncate">{[labelOf(SESSIONS, trade.session) !== "—" ? labelOf(SESSIONS, trade.session) : null, trade.emotion].filter(Boolean).join(" · ") || "—"}</div>
                                            {trade.mistakes?.length > 0 && <div className="truncate text-destructive/80">{trade.mistakes.join(", ")}</div>}
                                        </TableCell>
                                        <TableCell className="text-right pr-5" onClick={(e) => e.stopPropagation()}>
                                            <div className="flex items-center justify-end gap-0.5">
                                                <button onClick={() => navigate(`/trade/${trade.id}`)} className="btn btn-ghost btn-icon hover:!text-primary" title="View Details" aria-label="View details"><Eye /></button>
                                                <button onClick={() => openEditDialog(trade)} className="btn btn-ghost btn-icon" title="Edit" aria-label="Edit trade"><Edit2 /></button>
                                                <button onClick={() => handleDeleteTrade(trade)} className="btn btn-ghost btn-icon hover:!text-destructive" title="Delete" aria-label="Delete trade"><Trash2 /></button>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                );
                            })}
                        </TableBody>
                    </Table>
                )}

                <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-3">
                    <span className="text-xs text-muted-foreground">
                        {filtered.length ? `Showing ${(currentPage - 1) * PAGE_SIZE + 1}–${Math.min(currentPage * PAGE_SIZE, filtered.length)} of ${filtered.length}` : "No trades to show"}
                    </span>
                    <div className="flex items-center gap-2">
                        <button type="button" onClick={() => setPage(currentPage - 1)} disabled={currentPage <= 1} className="btn btn-secondary btn-sm"><ChevronLeft /> Previous</button>
                        <span className="num text-xs text-muted-foreground">{currentPage} / {pageCount}</span>
                        <button type="button" onClick={() => setPage(currentPage + 1)} disabled={currentPage >= pageCount} className="btn btn-secondary btn-sm">Next <ChevronRight /></button>
                    </div>
                </div>
            </section>

            <TradeDialog open={isDialogOpen} onOpenChange={setIsDialogOpen} trade={editingTrade} onSave={handleSave} />
            <ImportDialog open={importOpen} onOpenChange={setImportOpen} />

            {!isOnline && (
                <div className="fixed bottom-4 left-4 z-40">
                    <div className="alert alert-warning backdrop-blur-xl shadow-lg"><WifiOff /> {serverNotice}</div>
                </div>
            )}
        </div>
    );
}

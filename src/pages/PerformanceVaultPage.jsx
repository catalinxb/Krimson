import { useMemo, useState } from "react";
import {
    TrendingUp, TrendingDown, Target, Scale, Wallet, Activity, CalendarDays, ChevronLeft, ChevronRight,
    BarChart3, PieChart as PieIcon, ClipboardCheck, AlertTriangle, Layers, Flame, Gauge,
} from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell, PieChart, Pie, AreaChart, Area, ReferenceLine } from "recharts";
import { useTrades } from "../context/TradeContext";
import { computeTradeStats, formatMoney, formatR, formatPct, CHART_COLORS, dayKey, labelOf, SESSIONS, EMOTIONS } from "../lib/tradeUtils";
import { Link } from "react-router-dom";
import { PageHeader, Panel, StatCard, EmptyState, chartTooltipStyle, chartAxisProps } from "../components/kit";

const RANGES = [
    { id: "30d", label: "30D", days: 30 },
    { id: "90d", label: "90D", days: 90 },
    { id: "ytd", label: "YTD" },
    { id: "1y", label: "1Y", days: 365 },
    { id: "all", label: "All" },
];

function rangeStart(id) {
    const now = new Date();
    if (id === "ytd") return new Date(now.getFullYear(), 0, 1);
    const r = RANGES.find((x) => x.id === id);
    return r?.days ? new Date(now.getTime() - r.days * 86400000) : null;
}

const signColor = (v) => (v >= 0 ? CHART_COLORS.win : CHART_COLORS.loss);

/* ---------------- Calendar heatmap ---------------- */
function PnLCalendar({ daily }) {
    const keys = Object.keys(daily).sort();
    const latest = keys.length ? new Date(keys[keys.length - 1] + "T00:00:00") : new Date();
    const [cursor, setCursor] = useState(() => new Date(latest.getFullYear(), latest.getMonth(), 1));

    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7; // Monday-first
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells = [...Array(firstWeekday).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => new Date(year, month, i + 1))];
    while (cells.length % 7) cells.push(null);

    const monthDays = cells.filter(Boolean).map((d) => daily[dayKey(d)]).filter(Boolean);
    const maxAbs = Math.max(1, ...monthDays.map((d) => Math.abs(d.pnl)));
    const monthTotal = monthDays.reduce((s, d) => s + d.pnl, 0);
    const greenDays = monthDays.filter((d) => d.pnl > 0).length;
    const todayKey = dayKey(new Date());

    return (
        <div>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1">
                    <button className="btn btn-ghost btn-icon" onClick={() => setCursor(new Date(year, month - 1, 1))} aria-label="Previous month"><ChevronLeft /></button>
                    <div className="min-w-[140px] text-center text-sm font-semibold">{cursor.toLocaleString(undefined, { month: "long", year: "numeric" })}</div>
                    <button className="btn btn-ghost btn-icon" onClick={() => setCursor(new Date(year, month + 1, 1))} aria-label="Next month"><ChevronRight /></button>
                </div>
                <div className="flex items-center gap-4 text-xs text-muted-foreground">
                    <span>Month <span className={`num font-semibold ${monthTotal >= 0 ? "text-success" : "text-destructive"}`}>{formatMoney(monthTotal, { sign: true })}</span></span>
                    <span>{greenDays}/{monthDays.length} green days</span>
                </div>
            </div>
            <div className="grid grid-cols-7 gap-1.5 text-center">
                {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                    <div key={d} className="pb-1 text-[10px] font-semibold uppercase tracking-wider text-subtle-foreground">{d}</div>
                ))}
                {cells.map((date, i) => {
                    if (!date) return <div key={i} />;
                    const k = dayKey(date);
                    const d = daily[k];
                    const intensity = d ? 0.15 + 0.6 * Math.min(1, Math.abs(d.pnl) / maxAbs) : 0;
                    const bg = d ? `color-mix(in srgb, ${signColor(d.pnl)} ${Math.round(intensity * 100)}%, transparent)` : undefined;
                    return (
                        <div
                            key={i}
                            title={d ? `${date.toDateString()}: ${formatMoney(d.pnl, { sign: true })} over ${d.count} trade${d.count === 1 ? "" : "s"}` : date.toDateString()}
                            aria-label={d ? `${date.toDateString()}, ${formatMoney(d.pnl, { sign: true })}, ${d.count} trades` : `${date.toDateString()}, no trades`}
                            className={`flex aspect-square flex-col justify-between rounded-lg border p-1.5 text-left sm:aspect-[1.5] xl:aspect-[2] ${d ? "border-transparent" : "border-border bg-muted/40"} ${k === todayKey ? "ring-1 ring-primary" : ""}`}
                            style={{ background: bg }}
                        >
                            <span className="text-[10px] font-medium text-muted-foreground">{date.getDate()}</span>
                            {d && (
                                <span className="hidden sm:block">
                                    <span className="num block truncate text-[11px] font-semibold text-foreground">{formatMoney(d.pnl, { sign: true, compact: true })}</span>
                                    <span className="block text-[10px] text-muted-foreground">{d.count} trade{d.count === 1 ? "" : "s"}</span>
                                </span>
                            )}
                        </div>
                    );
                })}
            </div>
            <div className="mt-3 flex items-center justify-end gap-3 text-[11px] text-muted-foreground">
                <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: CHART_COLORS.loss }} /> Loss day</span>
                <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: CHART_COLORS.win }} /> Profit day</span>
                <span>Darker = larger</span>
            </div>
        </div>
    );
}

/* ---------------- Breakdown table with inline diverging bars ---------------- */
const BREAKDOWNS = [
    { id: "asset", label: "Asset", key: "byAsset" },
    { id: "setup", label: "Setup", key: "bySetup", empty: "Tag trades with a setup to compare strategies." },
    { id: "session", label: "Session", key: "bySession", fmt: (k) => labelOf(SESSIONS, k), empty: "Record the session on your trades to see this." },
    { id: "weekday", label: "Weekday", key: "byWeekday" },
    { id: "hour", label: "Hour", key: "byHour" },
    { id: "emotion", label: "Emotion", key: "byEmotion", fmt: (k) => labelOf(EMOTIONS, k), empty: "Log your emotion on trades to see how it affects results." },
    { id: "direction", label: "Direction", key: "byDirection", fmt: (k) => (k === "long" ? "Long" : "Short") },
];

function Breakdown({ stats }) {
    const [tab, setTab] = useState("asset");
    const def = BREAKDOWNS.find((b) => b.id === tab);
    const rows = (stats[def.key] || []).filter((r) => r.trades > 0);
    const maxAbs = Math.max(1, ...rows.map((r) => Math.abs(r.pnl)));

    return (
        <div>
            <div className="mb-4 flex gap-1 overflow-x-auto rounded-lg border border-border bg-muted p-1" role="tablist">
                {BREAKDOWNS.map((b) => (
                    <button key={b.id} role="tab" aria-selected={tab === b.id} onClick={() => setTab(b.id)}
                        className={`h-8 shrink-0 rounded-md px-3 text-xs font-semibold transition-colors ${tab === b.id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
                        {b.label}
                    </button>
                ))}
            </div>
            {rows.length === 0 ? (
                <EmptyState title="Nothing to show yet" description={def.empty || "Log more trades to see this breakdown."} />
            ) : (
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="text-left text-[11px] uppercase tracking-[0.1em] text-subtle-foreground">
                                <th className="py-2 pr-3 font-semibold">{def.label}</th>
                                <th className="py-2 px-3 text-right font-semibold">Trades</th>
                                <th className="py-2 px-3 text-right font-semibold">Win %</th>
                                <th className="hidden py-2 px-3 text-right font-semibold sm:table-cell">Avg R</th>
                                <th className="py-2 pl-3 font-semibold">Net P&L</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                            {rows.map((r) => (
                                <tr key={r.key} className="hover:bg-accent/50">
                                    <td className="py-2.5 pr-3 font-medium">{def.fmt ? def.fmt(r.key) : r.key}</td>
                                    <td className="num py-2.5 px-3 text-right text-muted-foreground">{r.trades}</td>
                                    <td className="num py-2.5 px-3 text-right">{r.winRate.toFixed(0)}%</td>
                                    <td className="num hidden py-2.5 px-3 text-right sm:table-cell">{formatR(r.avgR)}</td>
                                    <td className="py-2.5 pl-3">
                                        <div className="flex items-center gap-3">
                                            <div className="relative h-2 w-28 shrink-0 rounded-full bg-muted sm:w-40" aria-hidden="true">
                                                <div className="absolute inset-y-0 left-1/2 w-px bg-border-strong" />
                                                <div
                                                    className="absolute inset-y-0 rounded-full"
                                                    style={{
                                                        background: signColor(r.pnl),
                                                        width: `${(Math.abs(r.pnl) / maxAbs) * 50}%`,
                                                        [r.pnl >= 0 ? "left" : "right"]: "50%",
                                                    }}
                                                />
                                            </div>
                                            <span className="num text-sm font-semibold">{formatMoney(r.pnl, { sign: true })}</span>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}

export function PerformanceVaultPage() {
    const { trades, profile } = useTrades();
    const [range, setRange] = useState("all");

    const inRange = useMemo(() => {
        const start = rangeStart(range);
        return start ? trades.filter((t) => new Date(t.startDate) >= start) : trades;
    }, [trades, range]);
    const s = useMemo(() => computeTradeStats(inRange, profile), [inRange, profile]);

    const pf = Number.isFinite(s.profitFactor) ? s.profitFactor.toFixed(2) : "∞";
    const streak = s.currentStreak.count ? `${s.currentStreak.count} ${s.currentStreak.type === "win" ? "win" : "loss"}${s.currentStreak.count === 1 ? "" : (s.currentStreak.type === "win" ? "s" : "es")} now` : "No active streak";

    return (
        <div>
            <PageHeader
                eyebrow="Performance vault"
                title="Statistics & Analysis"
                description="Where your edge comes from - and where it leaks."
                actions={
                    <div className="flex rounded-lg border border-border bg-muted p-1" role="radiogroup" aria-label="Date range">
                        {RANGES.map((r) => (
                            <button key={r.id} role="radio" aria-checked={range === r.id} onClick={() => setRange(r.id)}
                                className={`h-8 rounded-md px-3 text-xs font-semibold transition-colors ${range === r.id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
                                {r.label}
                            </button>
                        ))}
                    </div>
                }
            />

            {s.total === 0 ? (
                <div className="panel">
                    <EmptyState icon={BarChart3} title={trades.length ? "No trades in this period" : "No data yet"}
                        description={trades.length ? "Pick a longer date range." : "Log some trades in the terminal and your analytics will appear here."} />
                </div>
            ) : (
                <>
                    <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                        <StatCard accent label="Net P&L" icon={Wallet} tone={s.totalPnL >= 0 ? "success" : "danger"} value={formatMoney(s.totalPnL, { sign: true })} hint={s.returnPct != null ? `${formatPct(s.returnPct, { sign: true })} return · ${s.total} trades` : `${s.total} trades · ${formatMoney(s.totalFees)} fees`} />
                        <StatCard label="Win rate" icon={Target} value={`${s.winRate.toFixed(1)}%`} hint={`${s.winners}W · ${s.losers}L · ${s.breakeven}BE`} />
                        <StatCard label="Profit factor" icon={Scale} tone={s.profitFactor >= 1 ? "success" : "danger"} value={pf} hint="Gross profit ÷ gross loss" />
                        <StatCard label="Expectancy" icon={Gauge} tone={s.expectancy >= 0 ? "success" : "danger"} value={formatMoney(s.expectancy, { sign: true })} hint="Average P&L per trade" />
                        <StatCard label="Avg R" icon={Activity} tone={s.avgR == null ? "default" : s.avgR >= 0 ? "success" : "danger"} value={formatR(s.avgR)} hint={s.rCount ? `${s.rCount} trades with a stop` : "Add stop losses to track R"} />
                        <StatCard label="Max drawdown" icon={TrendingDown} tone={s.maxDrawdown < 0 ? "danger" : "default"} value={formatMoney(s.maxDrawdown)} hint={s.maxDrawdownPct != null ? `${formatPct(s.maxDrawdownPct)} of account` : "Largest peak-to-trough drop"} />
                        <StatCard label="Streaks" icon={Flame} value={<>{s.bestWinStreak}<span className="text-base text-subtle-foreground">W</span> / {s.worstLossStreak}<span className="text-base text-subtle-foreground">L</span></>} hint={streak} />
                        <StatCard label="Avg win / loss" icon={TrendingUp} value={s.avgLoss ? (s.avgProfit / s.avgLoss).toFixed(2) : "—"} hint={`${formatMoney(s.avgProfit)} vs ${formatMoney(s.avgLoss)}`} />
                    </div>

                    <div className="grid gap-4 lg:grid-cols-2">
                        <Panel className="lg:col-span-2" title="Equity curve" description="Cumulative P&L, trade by trade" icon={Activity} bodyClassName="p-5 pt-3">
                            <ResponsiveContainer width="100%" height={260}>
                                <AreaChart data={s.equityCurve} margin={{ left: -4, right: 8, top: 8 }} syncId="equity">
                                    <defs>
                                        <linearGradient id="vaultEquity" x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="0%" stopColor={CHART_COLORS.crimson} stopOpacity={0.3} />
                                            <stop offset="100%" stopColor={CHART_COLORS.crimson} stopOpacity={0} />
                                        </linearGradient>
                                    </defs>
                                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                                    <XAxis dataKey="label" {...chartAxisProps} minTickGap={40} />
                                    <YAxis {...chartAxisProps} tickFormatter={(v) => formatMoney(v, { compact: true })} width={72} />
                                    <ReferenceLine y={0} stroke="var(--border-strong)" />
                                    <Tooltip contentStyle={chartTooltipStyle} formatter={(v) => [formatMoney(v), "Equity"]} labelFormatter={(l, p) => `#${p?.[0]?.payload?.index ?? ""} · ${l} · ${p?.[0]?.payload?.asset ?? ""}`} />
                                    <Area type="monotone" dataKey="equity" stroke={CHART_COLORS.crimson} strokeWidth={2} fill="url(#vaultEquity)" activeDot={{ r: 4 }} />
                                </AreaChart>
                            </ResponsiveContainer>
                            <div className="mt-2 text-xs font-medium text-muted-foreground">Drawdown from peak</div>
                            <ResponsiveContainer width="100%" height={110}>
                                <AreaChart data={s.equityCurve} margin={{ left: -4, right: 8, top: 4 }} syncId="equity">
                                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                                    <XAxis dataKey="label" hide />
                                    <YAxis {...chartAxisProps} tickFormatter={(v) => formatMoney(v, { compact: true })} width={72} />
                                    <Tooltip contentStyle={chartTooltipStyle} formatter={(v) => [formatMoney(v), "Drawdown"]} />
                                    <Area type="stepAfter" dataKey="drawdown" stroke={CHART_COLORS.loss} strokeWidth={1.5} fill={CHART_COLORS.loss} fillOpacity={0.2} />
                                </AreaChart>
                            </ResponsiveContainer>
                        </Panel>

                        <Panel className="lg:col-span-2" title="Daily P&L calendar" description="Every trading day at a glance" icon={CalendarDays}>
                            <PnLCalendar daily={s.daily} />
                        </Panel>

                        <Panel title="Monthly P&L" description={`${s.winningMonths} of ${s.monthlyPnL.length} months profitable`} icon={BarChart3}>
                            <ResponsiveContainer width="100%" height={240}>
                                <BarChart data={s.monthlyPnL} margin={{ left: -4, right: 8, top: 8 }}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                                    <XAxis dataKey="month" {...chartAxisProps} />
                                    <YAxis {...chartAxisProps} tickFormatter={(v) => formatMoney(v, { compact: true })} width={72} />
                                    <ReferenceLine y={0} stroke="var(--border-strong)" />
                                    <Tooltip contentStyle={chartTooltipStyle} cursor={{ fill: "var(--accent)" }} formatter={(v, _n, p) => [`${formatMoney(v, { sign: true })} · ${p.payload.trades} trades`, "P&L"]} />
                                    <Bar dataKey="pnl" radius={[4, 4, 4, 4]} maxBarSize={44}>
                                        {s.monthlyPnL.map((m) => <Cell key={m.key} fill={signColor(m.pnl)} />)}
                                    </Bar>
                                </BarChart>
                            </ResponsiveContainer>
                        </Panel>

                        <Panel title="R-multiple distribution" description={s.rCount ? `${s.rCount} trades with a stop loss` : "Add stop losses to unlock"} icon={Layers}>
                            {s.rCount ? (
                                <ResponsiveContainer width="100%" height={240}>
                                    <BarChart data={s.rBuckets} margin={{ left: -16, right: 8, top: 8 }}>
                                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                                        <XAxis dataKey="label" {...chartAxisProps} interval={1} />
                                        <YAxis {...chartAxisProps} allowDecimals={false} />
                                        <Tooltip contentStyle={chartTooltipStyle} cursor={{ fill: "var(--accent)" }} formatter={(v) => [v, "Trades"]} labelFormatter={(_l, p) => p?.[0]?.payload?.range} />
                                        <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={28}>
                                            {s.rBuckets.map((b) => <Cell key={b.label} fill={b.from >= 0 ? CHART_COLORS.win : CHART_COLORS.loss} />)}
                                        </Bar>
                                    </BarChart>
                                </ResponsiveContainer>
                            ) : (
                                <EmptyState title="No R data yet" description="R-multiple = profit ÷ initial risk. Enter a stop loss on your trades to see it." />
                            )}
                        </Panel>

                        <Panel className="lg:col-span-2" title="Performance breakdown" description="Find out which assets, setups and times actually make you money" icon={Target}>
                            <Breakdown stats={s} />
                        </Panel>

                        <Panel className="lg:col-span-2" title="Plan adherence" icon={ClipboardCheck}
                            description={s.plan.rated ? `You followed your plan on ${s.plan.adherence.toFixed(0)}% of ${s.plan.rated} rated trades` : "Mark trades as followed / broke the plan to see what discipline is worth"}>
                            {s.plan.rated ? (
                                <div className="grid gap-4 sm:grid-cols-2">
                                    {[["Followed the plan", s.plan.followed, CHART_COLORS.win], ["Broke the plan", s.plan.broke, CHART_COLORS.loss]].map(([label, g, color]) => (
                                        <div key={label} className="rounded-xl border border-border p-4">
                                            <div className="flex items-center gap-2 text-sm font-medium"><span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} /> {label}</div>
                                            <div className={`num mt-2 text-2xl font-semibold ${g.pnl >= 0 ? "text-success" : "text-destructive"}`}>{formatMoney(g.pnl, { sign: true })}</div>
                                            <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
                                                <div><dt className="text-subtle-foreground">Trades</dt><dd className="num font-semibold">{g.trades}</dd></div>
                                                <div><dt className="text-subtle-foreground">Win rate</dt><dd className="num font-semibold">{g.winRate.toFixed(0)}%</dd></div>
                                                <div><dt className="text-subtle-foreground">Avg / trade</dt><dd className="num font-semibold">{formatMoney(g.avgPnl, { sign: true })}</dd></div>
                                            </dl>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <EmptyState title="No rated trades yet" description="When you log a trade, answer 'Followed the plan?' - or tick your playbook checklist."
                                    action={<Link to="/playbook" className="btn btn-secondary btn-sm">Open playbook</Link>} />
                            )}
                        </Panel>

                        <Panel title="What mistakes cost you" description="Net P&L of trades tagged with each mistake" icon={AlertTriangle}>
                            {s.byMistake.length ? (
                                <ul className="divide-y divide-border">
                                    {s.byMistake.map((m) => (
                                        <li key={m.key} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                                            <span className="font-medium">{m.key}</span>
                                            <span className="flex items-center gap-4">
                                                <span className="text-xs text-muted-foreground">{m.trades} trade{m.trades === 1 ? "" : "s"}</span>
                                                <span className="num w-24 text-right font-semibold">{formatMoney(m.pnl, { sign: true })}</span>
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            ) : (
                                <EmptyState title="No mistakes tagged" description="Tag mistakes when you log trades to see what they're costing you." />
                            )}
                        </Panel>

                        <Panel title="Win / loss mix" description={`${s.winRate.toFixed(1)}% win rate`} icon={PieIcon}>
                            <div className="grid items-center gap-4 sm:grid-cols-[1fr_auto]">
                                <ResponsiveContainer width="100%" height={200}>
                                    <PieChart>
                                        <Pie data={s.distribution} cx="50%" cy="50%" innerRadius={58} outerRadius={88} paddingAngle={2} dataKey="value" stroke="var(--card)" strokeWidth={2}>
                                            {s.distribution.map((d) => <Cell key={d.name} fill={d.color} />)}
                                        </Pie>
                                        <Tooltip contentStyle={chartTooltipStyle} />
                                    </PieChart>
                                </ResponsiveContainer>
                                <ul className="space-y-2 text-sm">
                                    {s.distribution.map((d) => (
                                        <li key={d.name} className="flex items-center justify-between gap-6 rounded-lg bg-muted px-3 py-2">
                                            <span className="flex items-center gap-2 text-muted-foreground"><span className="h-2.5 w-2.5 rounded-full" style={{ background: d.color }} />{d.name}</span>
                                            <span className="num font-semibold">{d.value}</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        </Panel>
                    </div>
                </>
            )}
        </div>
    );
}

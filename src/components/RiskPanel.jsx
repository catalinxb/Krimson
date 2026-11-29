import { Link } from "react-router-dom";
import { ShieldAlert, ShieldCheck, Target, CalendarClock, OctagonX } from "lucide-react";
import { computeRiskStatus, formatMoney } from "../lib/tradeUtils";

function Meter({ value, max, danger, warn }) {
    const pct = max ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
    const color = danger ? "bg-destructive" : warn ? "bg-warning" : "bg-success";
    return (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
            <div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${pct}%` }} />
        </div>
    );
}

// "Today" panel: daily loss limit, max trades per day and the monthly target.
export function RiskPanel({ trades, profile }) {
    const r = computeRiskStatus(trades, profile);
    if (!r.hasRules) return null;

    const stop = r.lossLimitHit || r.maxTradesHit;
    return (
        <section className={`panel mb-6 p-4 sm:p-5 ${stop ? "!border-destructive/50" : ""}`} aria-label="Risk rules">
            {stop && (
                <div className="alert alert-danger mb-4" role="alert">
                    <OctagonX />
                    <span>
                        <strong>Stop trading for today.</strong>{" "}
                        {r.lossLimitHit ? `You've hit your daily loss limit of ${formatMoney(r.lossLimit)}.` : `You've reached your limit of ${r.maxTrades} trades.`}
                    </span>
                </div>
            )}
            {!stop && r.lossLimitNear && (
                <div className="alert alert-warning mb-4" role="status">
                    <ShieldAlert /> You're down {formatMoney(-r.todayPnl)} today - close to your {formatMoney(r.lossLimit)} daily limit.
                </div>
            )}
            <div className="grid gap-4 sm:grid-cols-3">
                <div>
                    <div className="flex items-center justify-between">
                        <span className="eyebrow flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5" /> Today's P&L</span>
                        <span className={`num text-sm font-semibold ${r.todayPnl > 0 ? "text-success" : r.todayPnl < 0 ? "text-destructive" : ""}`}>{formatMoney(r.todayPnl, { sign: true })}</span>
                    </div>
                    {r.lossLimit ? (
                        <>
                            <Meter value={Math.max(0, -r.todayPnl)} max={r.lossLimit} danger={r.lossLimitHit} warn={r.lossLimitNear} />
                            <div className="mt-1 text-[11px] text-muted-foreground">Daily loss limit {formatMoney(r.lossLimit)}</div>
                        </>
                    ) : <div className="mt-2 text-[11px] text-subtle-foreground">No daily loss limit set</div>}
                </div>
                <div>
                    <div className="flex items-center justify-between">
                        <span className="eyebrow flex items-center gap-1.5"><CalendarClock className="h-3.5 w-3.5" /> Trades today</span>
                        <span className="num text-sm font-semibold">{r.todayTrades}{r.maxTrades ? ` / ${r.maxTrades}` : ""}</span>
                    </div>
                    {r.maxTrades ? (
                        <>
                            <Meter value={r.todayTrades} max={r.maxTrades} danger={r.maxTradesHit} warn={r.todayTrades === r.maxTrades - 1} />
                            <div className="mt-1 text-[11px] text-muted-foreground">Max {r.maxTrades} per day</div>
                        </>
                    ) : <div className="mt-2 text-[11px] text-subtle-foreground">No trade limit set</div>}
                </div>
                <div>
                    <div className="flex items-center justify-between">
                        <span className="eyebrow flex items-center gap-1.5"><Target className="h-3.5 w-3.5" /> This month</span>
                        <span className={`num text-sm font-semibold ${r.monthPnl > 0 ? "text-success" : r.monthPnl < 0 ? "text-destructive" : ""}`}>{formatMoney(r.monthPnl, { sign: true })}</span>
                    </div>
                    {r.target ? (
                        <>
                            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={Math.round(r.targetProgress)} aria-valuemin={0} aria-valuemax={100}>
                                <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${r.targetProgress}%` }} />
                            </div>
                            <div className="mt-1 text-[11px] text-muted-foreground">{Math.round(r.targetProgress)}% of {formatMoney(r.target)} target</div>
                        </>
                    ) : <div className="mt-2 text-[11px] text-subtle-foreground">No monthly target set</div>}
                </div>
            </div>
            <div className="mt-3 text-right">
                <Link to="/profile?section=risk" className="text-[11px] font-medium text-muted-foreground hover:text-primary">Edit risk rules →</Link>
            </div>
        </section>
    );
}

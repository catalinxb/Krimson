import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { NotebookTabs, ChevronLeft, ChevronRight, Save, Trash2, Loader2, Sunrise, Sunset, CalendarDays } from "lucide-react";
import { useTrades } from "../context/TradeContext";
import { useConfirm, useToast } from "../components/feedback";
import { dayKey, getAdjustedPnl, formatMoney, todayKey } from "../lib/tradeUtils";
import { PageHeader, Panel, StatusBadge, DirectionBadge } from "../components/kit";

const MOODS = [
    { value: 1, label: "Awful" },
    { value: 2, label: "Rough" },
    { value: 3, label: "Okay" },
    { value: 4, label: "Good" },
    { value: 5, label: "Great" },
];

const fromKey = (k) => new Date(`${k}T12:00:00`);

function MiniCalendar({ selected, onSelect, marks }) {
    const sel = fromKey(selected);
    const [cursor, setCursor] = useState(() => new Date(sel.getFullYear(), sel.getMonth(), 1));
    const y = cursor.getFullYear();
    const m = cursor.getMonth();
    const offset = (new Date(y, m, 1).getDay() + 6) % 7;
    const days = new Date(y, m + 1, 0).getDate();
    const cells = [...Array(offset).fill(null), ...Array.from({ length: days }, (_, i) => new Date(y, m, i + 1))];
    const today = todayKey();

    return (
        <div>
            <div className="mb-3 flex items-center justify-between">
                <button className="btn btn-ghost btn-icon" onClick={() => setCursor(new Date(y, m - 1, 1))} aria-label="Previous month"><ChevronLeft /></button>
                <span className="text-sm font-semibold">{cursor.toLocaleString(undefined, { month: "long", year: "numeric" })}</span>
                <button className="btn btn-ghost btn-icon" onClick={() => setCursor(new Date(y, m + 1, 1))} aria-label="Next month"><ChevronRight /></button>
            </div>
            <div className="grid grid-cols-7 gap-1 text-center">
                {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <div key={i} className="pb-1 text-[10px] font-semibold text-subtle-foreground">{d}</div>)}
                {cells.map((date, i) => {
                    if (!date) return <div key={i} />;
                    const k = dayKey(date);
                    const mark = marks[k];
                    const isSel = k === selected;
                    return (
                        <button
                            key={i}
                            onClick={() => onSelect(k)}
                            aria-label={`${date.toDateString()}${mark?.entry ? ", has journal entry" : ""}${mark?.trades ? `, ${mark.trades} trades` : ""}`}
                            aria-pressed={isSel}
                            className={`relative flex aspect-square flex-col items-center justify-center rounded-lg text-xs transition-colors ${isSel ? "bg-primary text-primary-foreground" : "hover:bg-accent"} ${k === today && !isSel ? "ring-1 ring-primary" : ""}`}
                        >
                            {date.getDate()}
                            <span className="absolute bottom-1 flex items-center gap-0.5">
                                {mark?.entry && <span className={`h-0.5 w-2.5 rounded-full ${isSel ? "bg-primary-foreground" : "bg-primary"}`} />}
                                {mark?.trades > 0 && <span className={`h-1 w-1 rounded-full ${isSel ? "bg-primary-foreground/70" : mark.pnl >= 0 ? "bg-success" : "bg-destructive"}`} />}
                            </span>
                        </button>
                    );
                })}
            </div>
            <div className="mt-3 flex items-center justify-center gap-4 text-[11px] text-muted-foreground">
                <span className="flex items-center gap-1"><span className="h-0.5 w-2.5 rounded-full bg-primary" /> Journal</span>
                <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-success" /> Profit day</span>
                <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-destructive" /> Loss day</span>
            </div>
        </div>
    );
}

export function JournalPage() {
    const { journal, trades, profile, saveJournalEntry, deleteJournalEntry } = useTrades();
    const confirm = useConfirm();
    const { toast } = useToast();
    const [date, setDate] = useState(todayKey);
    const [form, setForm] = useState({ premarket: "", review: "", mood: null });
    const [dirty, setDirty] = useState(false);
    const [saving, setSaving] = useState(false);

    const entry = journal.find((j) => j.date === date) || null;

    // Load the selected day's entry into the editor
    const [loadedFor, setLoadedFor] = useState(null);
    const loadKey = `${date}:${entry?.updatedAt || "none"}`;
    if (loadedFor !== loadKey && !dirty) {
        setLoadedFor(loadKey);
        setForm({ premarket: entry?.premarket || "", review: entry?.review || "", mood: entry?.mood || null });
    }

    const marks = useMemo(() => {
        const out = {};
        journal.forEach((j) => { out[j.date] = { ...(out[j.date] || {}), entry: true }; });
        trades.forEach((t) => {
            const k = dayKey(new Date(t.startDate));
            const m = out[k] || (out[k] = { trades: 0, pnl: 0 });
            m.trades = (m.trades || 0) + 1;
            m.pnl = (m.pnl || 0) + getAdjustedPnl(t, profile);
        });
        return out;
    }, [journal, trades, profile]);

    const dayTrades = useMemo(() => trades.filter((t) => dayKey(new Date(t.startDate)) === date), [trades, date]);
    const dayPnl = dayTrades.reduce((s, t) => s + getAdjustedPnl(t, profile), 0);

    const update = (patch) => { setForm((f) => ({ ...f, ...patch })); setDirty(true); };

    const selectDate = async (k) => {
        if (k === date) return;
        if (dirty && !(await confirm({ title: "Discard unsaved changes?", message: "Your edits to this day haven't been saved.", confirmLabel: "Discard" }))) return;
        setDirty(false);
        setLoadedFor(null);
        setDate(k);
    };

    const save = async () => {
        setSaving(true);
        try {
            await saveJournalEntry({ date, ...form });
            setDirty(false);
            toast({ type: "success", title: "Journal saved", description: fromKey(date).toDateString() });
        } catch (err) {
            toast({ type: "error", title: "Couldn't save", description: err.message });
        } finally {
            setSaving(false);
        }
    };

    const remove = async () => {
        if (!(await confirm({ title: "Delete this journal entry?", confirmLabel: "Delete", danger: true }))) return;
        try {
            await deleteJournalEntry(date);
            setDirty(false);
            setLoadedFor(null);
            toast({ type: "success", title: "Entry deleted" });
        } catch (err) {
            toast({ type: "error", title: "Couldn't delete", description: err.message });
        }
    };

    // Ctrl/Cmd+S saves
    useEffect(() => {
        const onKey = (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); if (dirty && !saving) save(); }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    });

    // Warn before leaving the page with unsaved edits
    useEffect(() => {
        if (!dirty) return;
        const onBeforeUnload = (e) => { e.preventDefault(); e.returnValue = ""; };
        window.addEventListener("beforeunload", onBeforeUnload);
        return () => window.removeEventListener("beforeunload", onBeforeUnload);
    }, [dirty]);

    return (
        <div>
            <PageHeader eyebrow="Daily journal" title="Journal" description="Plan before the session, reflect after it. Consistency here shows up in your P&L." />

            <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
                <div className="space-y-4">
                    <Panel bodyClassName="p-4"><MiniCalendar selected={date} onSelect={selectDate} marks={marks} /></Panel>
                    <Panel title="Recent entries" icon={NotebookTabs} bodyClassName="p-2">
                        {journal.length === 0 ? (
                            <p className="p-3 text-sm text-muted-foreground">No entries yet. Start with today's plan.</p>
                        ) : (
                            <ul>
                                {journal.slice(0, 8).map((j) => (
                                    <li key={j.date}>
                                        <button onClick={() => selectDate(j.date)} className={`nav-link w-full justify-between ${j.date === date ? "active" : ""}`}>
                                            <span>{fromKey(j.date).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</span>
                                            {j.mood && <span className="text-[11px] text-muted-foreground">{MOODS[j.mood - 1].label}</span>}
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </Panel>
                </div>

                <div className="space-y-4">
                    <section className="panel p-5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <h2 className="text-lg font-semibold">{fromKey(date).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}</h2>
                                <p className="text-xs text-muted-foreground">{entry ? `Last saved ${new Date(entry.updatedAt).toLocaleString()}` : "No entry for this day yet"}{dirty ? " · unsaved changes" : ""}</p>
                            </div>
                            <div className="flex gap-2">
                                {entry && <button className="btn btn-ghost btn-sm hover:!text-destructive" onClick={remove}><Trash2 /> Delete</button>}
                                <button className="btn btn-primary btn-sm" onClick={save} disabled={!dirty || saving}>{saving ? <Loader2 className="animate-spin" /> : <Save />} Save</button>
                            </div>
                        </div>

                        <div className="mt-5">
                            <div className="field-label">How was your state of mind?</div>
                            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Mood">
                                {MOODS.map((m) => (
                                    <button key={m.value} role="radio" aria-checked={form.mood === m.value} onClick={() => update({ mood: form.mood === m.value ? null : m.value })}
                                        className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${form.mood === m.value ? "border-primary/50 bg-primary-soft text-primary" : "border-border text-muted-foreground hover:text-foreground"}`}>
                                        {m.value} · {m.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="mt-5 grid gap-4 xl:grid-cols-2">
                            <div>
                                <label htmlFor="premarket" className="field-label flex items-center gap-1.5"><Sunrise className="h-3.5 w-3.5" /> Pre-market plan</label>
                                <textarea id="premarket" value={form.premarket} onChange={(e) => update({ premarket: e.target.value })} maxLength={10000}
                                    placeholder={"Key levels, news, bias, what you'll trade (and what you won't)…"}
                                    className="field !h-auto min-h-[220px] py-2.5 text-sm leading-relaxed" />
                            </div>
                            <div>
                                <label htmlFor="review" className="field-label flex items-center gap-1.5"><Sunset className="h-3.5 w-3.5" /> End-of-day review</label>
                                <textarea id="review" value={form.review} onChange={(e) => update({ review: e.target.value })} maxLength={10000}
                                    placeholder={"Did you follow the plan? What went well? What will you do differently tomorrow?"}
                                    className="field !h-auto min-h-[220px] py-2.5 text-sm leading-relaxed" />
                            </div>
                        </div>
                        <p className="mt-2 text-[11px] text-subtle-foreground">Tip: Ctrl+S saves.</p>
                    </section>

                    <Panel title="Trades this day" icon={CalendarDays}
                        actions={dayTrades.length > 0 && <span className={`num text-sm font-semibold ${dayPnl >= 0 ? "text-success" : "text-destructive"}`}>{formatMoney(dayPnl, { sign: true })}</span>}>
                        {dayTrades.length === 0 ? (
                            <p className="text-sm text-muted-foreground">No trades on this day.</p>
                        ) : (
                            <ul className="divide-y divide-border">
                                {dayTrades.map((t) => {
                                    const pnl = getAdjustedPnl(t, profile);
                                    return (
                                        <li key={t.id}>
                                            <Link to={`/trade/${t.id}`} className="flex items-center justify-between gap-3 py-2.5 text-sm hover:text-primary">
                                                <span className="flex items-center gap-2">
                                                    <span className="font-semibold">{t.asset}</span>
                                                    <DirectionBadge direction={t.direction} />
                                                    {t.setup && <span className="hidden text-xs text-muted-foreground sm:inline">{t.setup}</span>}
                                                </span>
                                                <span className="flex items-center gap-3">
                                                    <StatusBadge status={t.status} />
                                                    <span className={`num w-24 text-right font-semibold ${pnl >= 0 ? "text-success" : "text-destructive"}`}>{formatMoney(pnl, { sign: true })}</span>
                                                </span>
                                            </Link>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </Panel>
                </div>
            </div>
        </div>
    );
}

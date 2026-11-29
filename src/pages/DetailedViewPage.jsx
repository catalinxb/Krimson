import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, Link } from "react-router";
import {
    ArrowLeft, Image as ImageIcon, NotebookPen, Hash, Clock, ArrowRightLeft, CalendarDays, FileQuestion, Edit2, Trash2,
    Shield, Brain, MessageSquareText, Send, Check, X, Loader2, Star, Maximize2,
} from "lucide-react";
import { useTrades } from "../context/TradeContext";
import { useConfirm, useToast } from "../components/feedback";
import { TradeDialog } from "../components/TradeDialog";
import { getAdjustedPnl, getRMultiple, formatMoney, formatR, labelOf, SESSIONS, EMOTIONS, TIMEFRAMES } from "../lib/tradeUtils";
import { PageHeader, Panel, StatCard, StatusBadge, DirectionBadge, EmptyState, Spinner } from "../components/kit";

function fmt(value) {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

function DetailList({ rows }) {
    return (
        <dl className="divide-y divide-border">
            {rows.map(({ icon: Icon, label, value }) => (
                <div key={label} className="flex items-center justify-between gap-4 py-2.5 first:pt-0 last:pb-0">
                    <dt className="flex items-center gap-2 text-sm text-muted-foreground">{Icon && <Icon className="h-3.5 w-3.5" />} {label}</dt>
                    <dd className="text-right text-sm">{value}</dd>
                </div>
            ))}
        </dl>
    );
}

function Notes({ tradeId, initialNotes, disabled }) {
    const { createNote, updateNote, deleteNote } = useTrades();
    const confirm = useConfirm();
    const { toast } = useToast();
    const [notes, setNotes] = useState(initialNotes || []);
    const [draft, setDraft] = useState("");
    const [busy, setBusy] = useState(false);
    const [editing, setEditing] = useState(null); // { id, content }

    useEffect(() => { setNotes(initialNotes || []); }, [initialNotes]);

    const add = async (e) => {
        e.preventDefault();
        const content = draft.trim();
        if (!content) return;
        setBusy(true);
        try {
            const note = await createNote(tradeId, content);
            setNotes((n) => [...n, note]);
            setDraft("");
        } catch (err) {
            toast({ type: "error", title: "Couldn't add note", description: err.message });
        } finally {
            setBusy(false);
        }
    };

    const saveEdit = async () => {
        const content = editing.content.trim();
        if (!content) return;
        try {
            const note = await updateNote(editing.id, content);
            setNotes((n) => n.map((x) => (x.id === note.id ? note : x)));
            setEditing(null);
        } catch (err) {
            toast({ type: "error", title: "Couldn't update note", description: err.message });
        }
    };

    const remove = async (note) => {
        if (!(await confirm({ title: "Delete this note?", confirmLabel: "Delete", danger: true }))) return;
        try {
            await deleteNote(note.id, tradeId);
            setNotes((n) => n.filter((x) => x.id !== note.id));
        } catch (err) {
            toast({ type: "error", title: "Couldn't delete note", description: err.message });
        }
    };

    if (disabled) {
        return <p className="text-sm text-muted-foreground">Notes are available once this trade has synced to the server.</p>;
    }

    return (
        <div className="space-y-4">
            {notes.length === 0 ? (
                <p className="text-sm text-muted-foreground">No notes yet. Add follow-ups, lessons or things to watch next time.</p>
            ) : (
                <ol className="relative space-y-4 border-l border-border pl-5">
                    {notes.map((note) => (
                        <li key={note.id} className="group relative">
                            <span className="absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-card bg-primary" />
                            <div className="flex items-center justify-between gap-2 text-[11px] text-subtle-foreground">
                                <span>{fmt(note.createdAt)}{note.updatedAt !== note.createdAt ? " · edited" : ""}</span>
                                {editing?.id !== note.id && (
                                    <span className="flex gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                                        <button className="btn btn-ghost btn-icon !h-7 !w-7" onClick={() => setEditing({ id: note.id, content: note.content })} aria-label="Edit note"><Edit2 /></button>
                                        <button className="btn btn-ghost btn-icon !h-7 !w-7 hover:!text-destructive" onClick={() => remove(note)} aria-label="Delete note"><Trash2 /></button>
                                    </span>
                                )}
                            </div>
                            {editing?.id === note.id ? (
                                <div className="mt-1 space-y-2">
                                    <textarea value={editing.content} onChange={(e) => setEditing({ ...editing, content: e.target.value })} className="field !h-auto min-h-[70px] py-2 text-sm" autoFocus />
                                    <div className="flex gap-2">
                                        <button className="btn btn-primary btn-sm" onClick={saveEdit}><Check /> Save</button>
                                        <button className="btn btn-ghost btn-sm" onClick={() => setEditing(null)}><X /> Cancel</button>
                                    </div>
                                </div>
                            ) : (
                                <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed">{note.content}</p>
                            )}
                        </li>
                    ))}
                </ol>
            )}
            <form onSubmit={add} className="flex items-end gap-2">
                <textarea value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add a note…" rows={2}
                    onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) add(e); }}
                    className="field !h-auto min-h-[44px] flex-1 py-2.5 text-sm" aria-label="New note" />
                <button type="submit" className="btn btn-primary btn-icon !h-11 !w-11" disabled={busy || !draft.trim()} aria-label="Add note">
                    {busy ? <Loader2 className="animate-spin" /> : <Send />}
                </button>
            </form>
        </div>
    );
}

export function DetailedViewPage() {
    const { id } = useParams();
    const navigate = useNavigate();
    const confirm = useConfirm();
    const { toast } = useToast();
    const { getTrade, fetchTradeById, editTrade, deleteTrade, profile } = useTrades();

    const listTrade = getTrade(id);
    const [full, setFull] = useState(null);
    const [loading, setLoading] = useState(true);
    const [editOpen, setEditOpen] = useState(false);
    const [lightbox, setLightbox] = useState(null);
    const [timeframe, setTimeframe] = useState("all");

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        fetchTradeById(id)
            .then((t) => { if (!cancelled) setFull(t); })
            .catch(() => {})
            .finally(() => { if (!cancelled) setLoading(false); });
        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id]);

    useEffect(() => {
        if (!lightbox) return;
        const onKey = (e) => { if (e.key === "Escape") setLightbox(null); };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [lightbox]);

    const trade = useMemo(
        () => (listTrade ? { ...full, ...listTrade, images: full?.images, notes: full?.notes } : full),
        [listTrade, full]
    );

    if (!trade) {
        return loading ? (
            <div className="flex justify-center py-24"><Spinner /></div>
        ) : (
            <div className="panel">
                <EmptyState icon={FileQuestion} title="Trade not found" description="This trade doesn't exist or you don't have access to it."
                    action={<button onClick={() => navigate("/terminal")} className="btn btn-primary btn-sm"><ArrowLeft /> Back to terminal</button>} />
            </div>
        );
    }

    const isLocal = String(trade.id).startsWith("local-");
    const pnl = getAdjustedPnl(trade, profile);
    const r = getRMultiple(trade);
    const tone = pnl > 0 ? "success" : pnl < 0 ? "danger" : "default";
    const plannedRR = trade.stopLoss && trade.takeProfit ? Math.abs(trade.takeProfit - trade.entry) / Math.abs(trade.entry - trade.stopLoss) : null;
    const images = trade.images || [];
    const timeframes = TIMEFRAMES.filter((tf) => images.some((img) => img.timeframe === tf));
    const shownImages = timeframe === "all" ? images : images.filter((img) => img.timeframe === timeframe);

    const handleDelete = async () => {
        const ok = await confirm({ title: `Delete ${trade.asset} trade?`, message: "This permanently removes the trade, its notes and screenshots.", confirmLabel: "Delete trade", danger: true });
        if (!ok) return;
        try {
            await deleteTrade(trade.id);
            toast({ type: "success", title: "Trade deleted" });
            navigate("/terminal");
        } catch (err) {
            toast({ type: "error", title: "Couldn't delete trade", description: err.message });
        }
    };

    const handleSave = async (data) => {
        await editTrade(data);
        setEditOpen(false);
        toast({ type: "success", title: "Trade updated" });
        fetchTradeById(trade.id).then(setFull).catch(() => {});
    };

    return (
        <div>
            <Link to="/terminal" className="btn btn-ghost btn-sm -ml-2 mb-4"><ArrowLeft /> Terminal</Link>
            <PageHeader
                eyebrow={<>Trade dossier · #{String(trade.id).padStart(6, "0")}</>}
                title={<span className="flex flex-wrap items-center gap-3">{trade.asset} <DirectionBadge direction={trade.direction} /> <StatusBadge status={trade.status} /></span>}
                description={trade.setup ? `Setup: ${trade.setup}` : "Full breakdown, review and chart analysis for this trade."}
                actions={
                    <>
                        <button className="btn btn-secondary" onClick={() => setEditOpen(true)}><Edit2 /> Edit</button>
                        <button className="btn btn-danger" onClick={handleDelete}><Trash2 /> Delete</button>
                    </>
                }
            />

            <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                <StatCard accent label="P&L" tone={tone} value={formatMoney(pnl, { sign: true })} hint={`${trade.pnlPercent > 0 ? "+" : ""}${Number(trade.pnlPercent || 0).toFixed(2)}% price move${trade.fees ? ` · ${formatMoney(trade.fees)} fees` : ""}`} />
                <StatCard label="R-multiple" tone={r == null ? "default" : r >= 0 ? "success" : "danger"} value={formatR(r)} hint={r == null ? "No stop loss recorded" : "Profit ÷ initial risk"} />
                <StatCard label="Entry → Exit" value={<span className="text-lg sm:text-xl">{trade.entry} → {trade.exit}</span>} hint={trade.pips != null ? `${trade.pips > 0 ? "+" : ""}${trade.pips} pips` : "Price"} />
                <StatCard label="Duration" value={<span className="text-lg sm:text-xl">{trade.duration || "—"}</span>} hint={fmt(trade.startDate)} />
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
                <Panel title="Risk & execution" icon={Shield}>
                    <DetailList rows={[
                        { label: "Stop loss", value: <span className="num">{trade.stopLoss ?? "—"}</span> },
                        { label: "Take profit", value: <span className="num">{trade.takeProfit ?? "—"}</span> },
                        { label: "Planned R:R", value: <span className="num">{plannedRR ? `1 : ${plannedRR.toFixed(2)}` : "—"}</span> },
                        { label: "Position size", value: <span className="num">{trade.positionSize ?? "—"}</span> },
                        { label: "Fees", value: <span className="num">{trade.fees ? formatMoney(trade.fees) : "—"}</span> },
                        ...(trade.actualPnl != null ? [{ label: "Actual P&L (broker)", value: <span className="num">{formatMoney(trade.actualPnl, { sign: true })}</span> }] : []),
                    ]} />
                </Panel>

                <Panel title="Context" icon={Brain}>
                    <DetailList rows={[
                        { label: "Setup", value: trade.setup || "—" },
                        { label: "Followed plan", value: trade.followedPlan == null ? "—" : <span className={`badge ${trade.followedPlan ? "badge-success" : "badge-danger"}`}>{trade.followedPlan ? "Yes" : "No"}</span> },
                        { label: "Session", value: labelOf(SESSIONS, trade.session) },
                        { label: "Emotion", value: labelOf(EMOTIONS, trade.emotion) },
                        {
                            label: "Confidence",
                            value: trade.confidence ? (
                                <span className="inline-flex gap-0.5" aria-label={`${trade.confidence} of 5`}>
                                    {[1, 2, 3, 4, 5].map((n) => <Star key={n} className={`h-3.5 w-3.5 ${n <= trade.confidence ? "fill-primary text-primary" : "text-subtle-foreground"}`} />)}
                                </span>
                            ) : "—",
                        },
                    ]} />
                    {trade.rulesChecked?.length > 0 && (
                        <div className="mt-4">
                            <div className="eyebrow mb-1.5">Rules met</div>
                            <ul className="space-y-1 text-xs text-muted-foreground">{trade.rulesChecked.map((r) => <li key={r}>✓ {r}</li>)}</ul>
                        </div>
                    )}
                    {trade.mistakes?.length > 0 && (
                        <div className="mt-4 flex flex-wrap gap-1.5">
                            {trade.mistakes.map((m) => <span key={m} className="badge badge-danger normal-case tracking-normal">{m}</span>)}
                        </div>
                    )}
                </Panel>

                <Panel title="Timing" icon={Clock}>
                    <DetailList rows={[
                        { icon: CalendarDays, label: "Opened", value: fmt(trade.startDate) },
                        { icon: CalendarDays, label: "Closed", value: fmt(trade.endDate) },
                        { icon: Clock, label: "Duration", value: trade.duration || "—" },
                        { icon: ArrowRightLeft, label: "Direction", value: <DirectionBadge direction={trade.direction} /> },
                        { icon: Hash, label: "Trade ID", value: <span className="num text-muted-foreground">#{String(trade.id).padStart(6, "0")}</span> },
                    ]} />
                </Panel>

                <Panel className="lg:col-span-2" title="Trade review" description="Your analysis and lessons learned" icon={NotebookPen}>
                    {trade.review ? (
                        <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/85">{trade.review}</p>
                    ) : (
                        <EmptyState title="No review yet" description="Use Edit to write what went well and what to improve."
                            action={<button className="btn btn-secondary btn-sm" onClick={() => setEditOpen(true)}><Edit2 /> Write a review</button>} />
                    )}
                </Panel>

                <Panel title="Notes" description="Follow-ups added after the trade" icon={MessageSquareText}>
                    {loading && !full ? <Spinner /> : <Notes tradeId={trade.id} initialNotes={full?.notes} disabled={isLocal} />}
                </Panel>

                <Panel className="lg:col-span-3" title="Chart screenshots" description="Multi-timeframe analysis" icon={ImageIcon}
                    actions={images.length > 0 && <span className="badge badge-neutral">{images.length} image{images.length === 1 ? "" : "s"}</span>}>
                    {loading && !full ? (
                        <div className="flex justify-center py-8"><Spinner /></div>
                    ) : images.length === 0 ? (
                        <EmptyState title="No screenshots" description="Paste or drop chart images when editing this trade." />
                    ) : (
                        <>
                            {timeframes.length > 1 && (
                                <div className="mb-4 flex flex-wrap gap-1.5">
                                    {["all", ...timeframes].map((tf) => (
                                        <button key={tf} onClick={() => setTimeframe(tf)}
                                            className={`rounded-md border px-3 py-1 text-xs font-semibold ${timeframe === tf ? "border-primary/50 bg-primary-soft text-primary" : "border-border text-muted-foreground hover:text-foreground"}`}>
                                            {tf === "all" ? "All" : tf}
                                        </button>
                                    ))}
                                </div>
                            )}
                            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                                {shownImages.map((img) => (
                                    <button key={img.id || img.url} onClick={() => setLightbox(img)} className="group relative overflow-hidden rounded-xl border border-border bg-surface text-left">
                                        <img src={img.url} alt={`${img.timeframe} chart`} className="h-56 w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]" />
                                        <span className="absolute left-2 top-2 rounded-md bg-primary px-1.5 py-0.5 text-[11px] font-semibold text-primary-foreground">{img.timeframe}</span>
                                        <span className="absolute right-2 top-2 rounded-md bg-black/60 p-1 text-white opacity-0 transition-opacity group-hover:opacity-100"><Maximize2 className="h-3.5 w-3.5" /></span>
                                    </button>
                                ))}
                            </div>
                        </>
                    )}
                </Panel>
            </div>

            {lightbox && (
                <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm" onClick={() => setLightbox(null)} role="dialog" aria-label="Screenshot">
                    <button className="absolute right-4 top-4 btn btn-icon bg-white/10 text-white hover:bg-white/20" aria-label="Close"><X /></button>
                    <img src={lightbox.url} alt={`${lightbox.timeframe} chart`} className="max-h-[90vh] max-w-full rounded-lg object-contain" onClick={(e) => e.stopPropagation()} />
                </div>
            )}

            <TradeDialog open={editOpen} onOpenChange={setEditOpen} trade={trade} onSave={handleSave} />
        </div>
    );
}

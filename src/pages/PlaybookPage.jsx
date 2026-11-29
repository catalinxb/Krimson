import { useMemo, useState } from "react";
import { BookOpen, Plus, Edit2, Trash2, X, Loader2, ListChecks, GripVertical, ClipboardCheck } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "../components/ui/dialog";
import { useTrades } from "../context/TradeContext";
import { useConfirm, useToast } from "../components/feedback";
import { getAdjustedPnl, formatMoney, formatR, getRMultiple } from "../lib/tradeUtils";
import { PageHeader, EmptyState } from "../components/kit";

function setupStats(trades, name, profile) {
    const list = trades.filter((t) => t.setup === name);
    const w = list.filter((t) => t.status === "winner").length;
    const l = list.filter((t) => t.status === "loser").length;
    const rs = list.map(getRMultiple).filter((r) => r != null);
    const rated = list.filter((t) => typeof t.followedPlan === "boolean");
    const followed = rated.filter((t) => t.followedPlan);
    const pnlOf = (arr) => arr.reduce((s, t) => s + getAdjustedPnl(t, profile), 0);
    return {
        trades: list.length,
        winRate: w + l ? (w / (w + l)) * 100 : null,
        pnl: pnlOf(list),
        avgR: rs.length ? rs.reduce((a, b) => a + b, 0) / rs.length : null,
        adherence: rated.length ? (followed.length / rated.length) * 100 : null,
        followedPnl: pnlOf(followed),
        brokePnl: pnlOf(rated.filter((t) => !t.followedPlan)),
        rated: rated.length,
    };
}

function SetupEditor({ open, onOpenChange, setup, onSave }) {
    const [name, setName] = useState("");
    const [description, setDescription] = useState("");
    const [rules, setRules] = useState([]);
    const [draft, setDraft] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [lastOpened, setLastOpened] = useState(null);

    // Re-initialise whenever the dialog opens for a (possibly different) setup
    const key = open ? (setup?.id ?? setup?.name ?? "new") : null;
    if (key !== lastOpened) {
        setLastOpened(key);
        if (open) {
            setName(setup?.name || "");
            setDescription(setup?.description || "");
            setRules(setup?.rules || []);
            setDraft("");
            setError("");
            setBusy(false);
        }
    }

    const addRule = () => {
        const r = draft.trim();
        if (r && !rules.includes(r)) setRules((list) => [...list, r]);
        setDraft("");
    };
    const move = (i, d) => setRules((list) => {
        const next = [...list];
        const j = i + d;
        if (j < 0 || j >= next.length) return list;
        [next[i], next[j]] = [next[j], next[i]];
        return next;
    });

    const submit = async (e) => {
        e.preventDefault();
        if (!name.trim()) return setError("Give the setup a name.");
        setBusy(true);
        setError("");
        try {
            await onSave({ id: setup?.id, name: name.trim(), description: description.trim(), rules: draft.trim() ? [...rules, draft.trim()] : rules });
            onOpenChange(false);
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={(v) => !busy && onOpenChange(v)}>
            <DialogContent className="bg-card border-border text-foreground sm:max-w-xl rounded-2xl">
                <DialogHeader>
                    <DialogTitle className="text-xl font-semibold">{setup?.id ? "Edit setup" : "New setup"}</DialogTitle>
                    <DialogDescription className="text-sm text-muted-foreground">Define what a valid trade looks like. The rules become a checklist when you log trades.</DialogDescription>
                </DialogHeader>
                <form onSubmit={submit} className="space-y-4">
                    {error && <div className="alert alert-danger" role="alert">{error}</div>}
                    <div>
                        <label htmlFor="setup-name" className="field-label">Name</label>
                        <input id="setup-name" className="field !h-10" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="e.g. London breakout" autoFocus />
                        {setup?.id && name.trim() && name.trim() !== setup.name && <p className="mt-1 text-[11px] text-subtle-foreground">Renaming also updates trades tagged "{setup.name}".</p>}
                    </div>
                    <div>
                        <label htmlFor="setup-desc" className="field-label">Description</label>
                        <textarea id="setup-desc" className="field !h-auto min-h-[70px] py-2 text-sm" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} placeholder="When does this setup appear? What's the edge?" />
                    </div>
                    <div>
                        <div className="field-label">Rules checklist</div>
                        {rules.length > 0 && (
                            <ol className="mb-2 space-y-1.5">
                                {rules.map((r, i) => (
                                    <li key={r} className="flex items-center gap-2 rounded-lg border border-border bg-surface px-2 py-1.5 text-sm">
                                        <span className="flex flex-col">
                                            <button type="button" className="text-subtle-foreground hover:text-foreground disabled:opacity-30" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up">▲</button>
                                            <button type="button" className="text-subtle-foreground hover:text-foreground disabled:opacity-30" onClick={() => move(i, 1)} disabled={i === rules.length - 1} aria-label="Move down">▼</button>
                                        </span>
                                        <GripVertical className="h-3.5 w-3.5 text-subtle-foreground" />
                                        <span className="flex-1">{r}</span>
                                        <button type="button" className="btn btn-ghost btn-icon !h-7 !w-7" onClick={() => setRules((list) => list.filter((x) => x !== r))} aria-label={`Remove rule ${r}`}><X /></button>
                                    </li>
                                ))}
                            </ol>
                        )}
                        <div className="flex gap-2">
                            <input className="field !h-9 flex-1 text-sm" value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={200}
                                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addRule(); } }} placeholder="Add a rule, e.g. 'Stop beyond the range'" aria-label="New rule" />
                            <button type="button" className="btn btn-secondary btn-sm !h-9" onClick={addRule} disabled={!draft.trim()}><Plus /> Add</button>
                        </div>
                    </div>
                    <div className="flex gap-3 border-t border-border pt-4">
                        <button type="button" className="btn btn-secondary flex-1" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</button>
                        <button type="submit" className="btn btn-primary flex-1" disabled={busy}>{busy && <Loader2 className="animate-spin" />} Save setup</button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}

export function PlaybookPage() {
    const { playbook, trades, profile, savePlaybookSetup, deletePlaybookSetup } = useTrades();
    const confirm = useConfirm();
    const { toast } = useToast();
    const [editing, setEditing] = useState(null);
    const [open, setOpen] = useState(false);

    const unlisted = useMemo(() => {
        const names = new Set(playbook.map((p) => p.name));
        const counts = {};
        trades.forEach((t) => { if (t.setup && !names.has(t.setup)) counts[t.setup] = (counts[t.setup] || 0) + 1; });
        return Object.entries(counts).sort((a, b) => b[1] - a[1]);
    }, [playbook, trades]);

    const openEditor = (setup = null) => { setEditing(setup); setOpen(true); };

    const handleSave = async (setup) => {
        await savePlaybookSetup(setup);
        toast({ type: "success", title: setup.id ? "Setup updated" : "Setup added", description: setup.name });
    };

    const handleDelete = async (setup) => {
        const ok = await confirm({ title: `Delete "${setup.name}"?`, message: "Trades keep their setup tag; only the playbook entry and its rules are removed.", confirmLabel: "Delete setup", danger: true });
        if (!ok) return;
        try {
            await deletePlaybookSetup(setup.id);
            toast({ type: "success", title: "Setup deleted" });
        } catch (err) {
            toast({ type: "error", title: "Couldn't delete setup", description: err.message });
        }
    };

    return (
        <div>
            <PageHeader
                eyebrow="Playbook"
                title="Your setups"
                description="Write down exactly what you trade. When you log a trade, its setup's rules become a checklist - and you'll see how much following the plan is worth."
                actions={<button className="btn btn-primary" onClick={() => openEditor()}><Plus /> New setup</button>}
            />

            {unlisted.length > 0 && (
                <div className="panel mb-6 p-4">
                    <div className="text-sm font-medium">Setups you've traded but haven't documented</div>
                    <div className="mt-3 flex flex-wrap gap-2">
                        {unlisted.map(([name, count]) => (
                            <button key={name} className="btn btn-secondary btn-sm" onClick={() => openEditor({ name, rules: [] })}>
                                <Plus /> {name} <span className="text-subtle-foreground">· {count}</span>
                            </button>
                        ))}
                    </div>
                </div>
            )}

            {playbook.length === 0 ? (
                <div className="panel">
                    <EmptyState icon={BookOpen} title="No setups yet" description="Add your first setup and the rules a trade must meet to qualify."
                        action={<button className="btn btn-primary btn-sm" onClick={() => openEditor()}><Plus /> New setup</button>} />
                </div>
            ) : (
                <div className="grid gap-4 md:grid-cols-2">
                    {playbook.map((setup) => {
                        const st = setupStats(trades, setup.name, profile);
                        return (
                            <article key={setup.id} className="panel flex flex-col p-5">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <h2 className="text-base font-semibold">{setup.name}</h2>
                                        {setup.description && <p className="mt-1 text-sm text-muted-foreground">{setup.description}</p>}
                                    </div>
                                    <div className="flex shrink-0 gap-0.5">
                                        <button className="btn btn-ghost btn-icon" onClick={() => openEditor(setup)} aria-label={`Edit ${setup.name}`}><Edit2 /></button>
                                        <button className="btn btn-ghost btn-icon hover:!text-destructive" onClick={() => handleDelete(setup)} aria-label={`Delete ${setup.name}`}><Trash2 /></button>
                                    </div>
                                </div>

                                <dl className="mt-4 grid grid-cols-4 gap-2 rounded-lg bg-muted p-3 text-center">
                                    {[
                                        ["Trades", st.trades],
                                        ["Win %", st.winRate == null ? "—" : `${st.winRate.toFixed(0)}%`],
                                        ["Net", formatMoney(st.pnl, { sign: true, compact: true })],
                                        ["Avg R", formatR(st.avgR)],
                                    ].map(([k, v]) => (
                                        <div key={k}>
                                            <dt className="text-[10px] uppercase tracking-wider text-subtle-foreground">{k}</dt>
                                            <dd className={`num mt-0.5 text-sm font-semibold ${k === "Net" ? (st.pnl >= 0 ? "text-success" : "text-destructive") : ""}`}>{v}</dd>
                                        </div>
                                    ))}
                                </dl>

                                <div className="mt-4 flex-1">
                                    <div className="eyebrow mb-2 flex items-center gap-1.5"><ListChecks className="h-3.5 w-3.5" /> Rules</div>
                                    {setup.rules.length ? (
                                        <ol className="space-y-1.5 text-sm">
                                            {setup.rules.map((r, i) => (
                                                <li key={r} className="flex gap-2"><span className="num text-subtle-foreground">{i + 1}.</span> {r}</li>
                                            ))}
                                        </ol>
                                    ) : (
                                        <button className="text-sm text-primary hover:underline" onClick={() => openEditor(setup)}>Add rules →</button>
                                    )}
                                </div>

                                {st.rated > 0 && (
                                    <div className="mt-4 flex items-center justify-between gap-3 border-t border-border pt-3 text-xs">
                                        <span className="flex items-center gap-1.5 text-muted-foreground"><ClipboardCheck className="h-3.5 w-3.5" /> Followed plan {st.adherence.toFixed(0)}% of the time</span>
                                        <span className="text-muted-foreground">
                                            followed <span className="num font-semibold text-foreground">{formatMoney(st.followedPnl, { sign: true, compact: true })}</span>
                                            {" · "}broke <span className="num font-semibold text-foreground">{formatMoney(st.brokePnl, { sign: true, compact: true })}</span>
                                        </span>
                                    </div>
                                )}
                            </article>
                        );
                    })}
                </div>
            )}

            <SetupEditor open={open} onOpenChange={setOpen} setup={editing} onSave={handleSave} />
        </div>
    );
}

import { useEffect, useMemo, useRef, useState } from "react";
import { Upload, X, Loader2, Plus, Star, AlertTriangle, ClipboardCheck } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "./ui/dialog";
import { useTrades } from "../context/TradeContext";
import { COMMON_MISTAKES, EMOTIONS, SESSIONS, TIMEFRAMES, compressImage, formatMoney, getAdjustedPnl, getRMultiple, formatR, getRiskAmount, computeRiskStatus, computeTradeStats } from "../lib/tradeUtils";

function toLocalInput(value) {
    if (!value) return "";
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return value;
    return new Date(parsed.getTime() - parsed.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

const EMPTY = {
    asset: "", entry: "", exit: "", stopLoss: "", takeProfit: "", positionSize: "", fees: "", pips: "",
    startDate: "", endDate: "", direction: "long", status: "winner", review: "",
    setup: "", session: "", emotion: "", confidence: 0, mistakes: [],
    actualPnl: "", followedPlan: null, rulesChecked: [],
};

function Section({ title, children }) {
    return (
        <fieldset className="space-y-3">
            <legend className="eyebrow mb-3">{title}</legend>
            {children}
        </fieldset>
    );
}

function Field({ label, htmlFor, hint, children, className = "" }) {
    return (
        <div className={className}>
            <label htmlFor={htmlFor} className="field-label">{label}</label>
            {children}
            {hint && <p className="mt-1 text-[11px] text-subtle-foreground">{hint}</p>}
        </div>
    );
}

function Segmented({ value, onChange, options, name }) {
    return (
        <div className="grid grid-flow-col auto-cols-fr gap-1 rounded-lg border border-border bg-muted p-1" role="radiogroup" aria-label={name}>
            {options.map((o) => (
                <button
                    key={o.value}
                    type="button"
                    role="radio"
                    aria-checked={value === o.value}
                    onClick={() => onChange(o.value)}
                    className={`h-8 rounded-md text-xs font-semibold uppercase tracking-wide transition-colors ${value === o.value ? o.activeClass || "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
                >
                    {o.label}
                </button>
            ))}
        </div>
    );
}

function PlanToggle({ value, onChange, auto }) {
    return (
        <div className="flex flex-wrap items-center gap-3">
            <span className="flex items-center gap-1.5 text-sm text-muted-foreground"><ClipboardCheck className="h-4 w-4" /> Followed the plan?</span>
            <Segmented
                name="Followed plan"
                value={value === true ? "yes" : value === false ? "no" : "unset"}
                onChange={(v) => onChange(v === "yes" ? true : v === "no" ? false : null)}
                options={[
                    { value: "yes", label: "Yes", activeClass: "bg-success-soft text-success" },
                    { value: "no", label: "No", activeClass: "bg-destructive-soft text-destructive" },
                    { value: "unset", label: "Skip" },
                ]}
            />
            {auto && <span className="text-[11px] text-subtle-foreground">Set automatically from the checklist</span>}
        </div>
    );
}

export function TradeDialog({ open, onOpenChange, trade, onSave }) {
    const { fetchTradeById, trades, profile, playbook } = useTrades();
    const [planTouched, setPlanTouched] = useState(false);
    const [form, setForm] = useState(EMPTY);
    const [statusTouched, setStatusTouched] = useState(false);
    const [images, setImages] = useState([]);
    const [imagesLoaded, setImagesLoaded] = useState(true);
    const [currentTimeframe, setCurrentTimeframe] = useState("1H");
    const [customMistake, setCustomMistake] = useState("");
    const [isDragging, setIsDragging] = useState(false);
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);
    const fileInputRef = useRef(null);

    const knownSetups = useMemo(() => [...new Set(trades.map((t) => t.setup).filter(Boolean))].sort(), [trades]);

    useEffect(() => {
        if (!open) return;
        setError("");
        setSaving(false);
        setCustomMistake("");
        setPlanTouched(Boolean(trade && typeof trade.followedPlan === "boolean"));
        if (trade) {
            setForm({
                ...EMPTY,
                ...Object.fromEntries(Object.entries(trade).filter(([k]) => k in EMPTY).map(([k, v]) => [k, v ?? EMPTY[k]])),
                entry: String(trade.entry ?? ""),
                exit: String(trade.exit ?? ""),
                stopLoss: trade.stopLoss != null ? String(trade.stopLoss) : "",
                takeProfit: trade.takeProfit != null ? String(trade.takeProfit) : "",
                positionSize: trade.positionSize != null ? String(trade.positionSize) : "",
                fees: trade.fees != null ? String(trade.fees) : "",
                pips: trade.pips != null ? String(trade.pips) : "",
                startDate: toLocalInput(trade.startDate),
                endDate: toLocalInput(trade.endDate),
                mistakes: trade.mistakes || [],
                confidence: trade.confidence || 0,
                actualPnl: trade.actualPnl != null ? String(trade.actualPnl) : "",
                followedPlan: typeof trade.followedPlan === "boolean" ? trade.followedPlan : null,
                rulesChecked: trade.rulesChecked || [],
            });
            setStatusTouched(true);
            // Images aren't part of the list payload - fetch them for editing
            if (Array.isArray(trade.images)) {
                setImages(trade.images);
                setImagesLoaded(true);
            } else if (trade.imageCount > 0) {
                setImages([]);
                setImagesLoaded(false);
                fetchTradeById(trade.id)
                    .then((full) => { setImages(full?.images || []); setImagesLoaded(true); })
                    .catch(() => setImagesLoaded(false));
            } else {
                setImages([]);
                setImagesLoaded(true);
            }
        } else {
            const now = toLocalInput(new Date().toISOString());
            setForm({ ...EMPTY, startDate: now, endDate: now });
            setStatusTouched(false);
            setImages([]);
            setImagesLoaded(true);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [trade, open]);

    const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e?.target ? e.target.value : e }));

    // Derive outcome from prices until the user picks one explicitly
    useEffect(() => {
        if (statusTouched) return;
        const entry = parseFloat(form.entry);
        const exit = parseFloat(form.exit);
        if (!(entry > 0 && exit > 0)) return;
        const move = form.direction === "long" ? exit - entry : entry - exit;
        const next = Math.abs(move) < 1e-9 ? "breakeven" : move > 0 ? "winner" : "loser";
        if (next !== form.status) setForm((f) => ({ ...f, status: next }));
    }, [form.entry, form.exit, form.direction, form.status, statusTouched]);

    const preview = useMemo(() => {
        const t = {
            ...form,
            entry: parseFloat(form.entry),
            exit: parseFloat(form.exit),
            stopLoss: parseFloat(form.stopLoss) || null,
            pips: form.pips === "" ? null : Number(form.pips),
            positionSize: parseFloat(form.positionSize) || null,
            fees: parseFloat(form.fees) || 0,
        };
        if (!(t.entry > 0 && t.exit > 0)) return null;
        t.pnl = t.direction === "long" ? t.exit - t.entry : t.entry - t.exit;
        const tp = parseFloat(form.takeProfit);
        const plannedRR = t.stopLoss && tp ? Math.abs(tp - t.entry) / Math.abs(t.entry - t.stopLoss) : null;
        return { pnl: getAdjustedPnl(t, profile), r: getRMultiple(t), plannedRR };
    }, [form, profile]);

    const addFiles = async (files) => {
        const list = Array.from(files || []).filter((f) => f.type.startsWith("image/"));
        for (const file of list) {
            try {
                const url = await compressImage(file);
                setImages((prev) => [...prev, { id: `${Date.now()}-${Math.random()}`, url, timeframe: currentTimeframe }]);
            } catch {
                setError("Couldn't read one of the images.");
            }
        }
    };

    // Paste screenshots straight into the dialog
    useEffect(() => {
        if (!open) return;
        const onPaste = (e) => {
            const files = Array.from(e.clipboardData?.items || []).filter((i) => i.type.startsWith("image/")).map((i) => i.getAsFile()).filter(Boolean);
            if (files.length) addFiles(files);
        };
        document.addEventListener("paste", onPaste);
        return () => document.removeEventListener("paste", onPaste);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, currentTimeframe]);

    const toggleMistake = (m) => setForm((f) => ({ ...f, mistakes: f.mistakes.includes(m) ? f.mistakes.filter((x) => x !== m) : [...f.mistakes, m] }));
    const addCustomMistake = () => {
        const m = customMistake.trim();
        if (m && !form.mistakes.includes(m)) setForm((f) => ({ ...f, mistakes: [...f.mistakes, m] }));
        setCustomMistake("");
    };

    const playbookSetup = useMemo(
        () => playbook.find((p) => p.name.trim().toLowerCase() === (form.setup || "").trim().toLowerCase()) || null,
        [playbook, form.setup]
    );

    const toggleRule = (rule) => setForm((f) => {
        const rulesChecked = f.rulesChecked.includes(rule) ? f.rulesChecked.filter((r) => r !== rule) : [...f.rulesChecked, rule];
        // Until the user decides explicitly, "followed plan" = every rule ticked
        const auto = !planTouched && playbookSetup?.rules.length ? playbookSetup.rules.every((r) => rulesChecked.includes(r)) : f.followedPlan;
        return { ...f, rulesChecked, followedPlan: auto };
    });

    // Risk-rule warnings (informational - they don't block saving)
    const warnings = useMemo(() => {
        const list = [];
        const entry = parseFloat(form.entry);
        const sl = parseFloat(form.stopLoss);
        const balance = Number(profile?.startingBalance) > 0
            ? Number(profile.startingBalance) + computeTradeStats(trades.filter((t) => !trade || String(t.id) !== String(trade.id)), profile).totalPnL
            : null;
        if (balance && profile?.maxRiskPct && entry > 0 && sl > 0) {
            const risk = getRiskAmount({ entry, stopLoss: sl, positionSize: parseFloat(form.positionSize) || null }, profile);
            const pct = risk ? (risk / balance) * 100 : 0;
            if (pct > profile.maxRiskPct) list.push(`This trade risks ${pct.toFixed(2)}% of your account (your limit is ${profile.maxRiskPct}%).`);
        }
        if (!trade) {
            const status = computeRiskStatus(trades, profile);
            if (status.maxTradesHit) list.push(`You've already taken ${status.todayTrades} trades today (limit ${status.maxTrades}).`);
            if (status.lossLimitHit) list.push(`You've hit your daily loss limit of ${formatMoney(status.lossLimit)}.`);
        }
        return list;
    }, [form.entry, form.stopLoss, form.positionSize, profile, trades, trade]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        const entryNum = parseFloat(form.entry);
        const exitNum = parseFloat(form.exit);
        const sl = form.stopLoss === "" ? null : parseFloat(form.stopLoss);

        if (!form.asset.trim()) return setError("Asset name is required.");
        if (isNaN(entryNum) || entryNum <= 0) return setError("Entry price must be a valid positive number.");
        if (isNaN(exitNum) || exitNum <= 0) return setError("Exit price must be a valid positive number.");
        if (sl !== null && (isNaN(sl) || sl <= 0)) return setError("Stop loss must be a positive number.");
        if (sl !== null && sl === entryNum) return setError("Stop loss can't equal the entry price.");
        if (new Date(form.endDate) < new Date(form.startDate)) return setError("End date cannot be before start date.");
        if (form.actualPnl !== "" && !Number.isFinite(parseFloat(form.actualPnl))) return setError("Actual P&L must be a number.");

        const pnl = form.direction === "long" ? exitNum - entryNum : entryNum - exitNum;
        const tradeData = {
            ...(trade && { id: trade.id, noteCount: trade.noteCount }),
            ...form,
            asset: form.asset.trim().toUpperCase(),
            entry: entryNum,
            exit: exitNum,
            pnl,
            pnlPercent: (pnl / entryNum) * 100,
            pips: form.pips === "" ? null : parseFloat(form.pips),
            confidence: form.confidence || null,
            actualPnl: form.actualPnl === "" ? null : parseFloat(form.actualPnl),
            followedPlan: typeof form.followedPlan === "boolean" ? form.followedPlan : null,
            rulesChecked: playbookSetup ? form.rulesChecked.filter((r) => playbookSetup.rules.includes(r)) : [],
            imageCount: images.length,
            // Only send images when we actually have the full set (otherwise the server keeps its copy)
            ...(imagesLoaded ? { images: images.map(({ url, timeframe }) => ({ url, timeframe })) } : {}),
        };

        setError("");
        setSaving(true);
        try {
            await onSave(tradeData);
        } catch (err) {
            setError(err?.message || "Couldn't save the trade.");
        } finally {
            setSaving(false);
        }
    };

    const numberField = (key, label, placeholder, hint, step = "any") => (
        <Field label={label} htmlFor={key} hint={hint}>
            <input id={key} type="number" step={step} inputMode="decimal" placeholder={placeholder} value={form[key]} onChange={set(key)} className="field num !h-10" />
        </Field>
    );

    return (
        <Dialog open={open} onOpenChange={(v) => !saving && onOpenChange(v)}>
            <DialogContent className="bg-card border-border text-foreground sm:max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl p-0">
                <div className="sticky top-0 z-10 border-b border-border bg-card/95 px-6 py-4 backdrop-blur">
                    <DialogHeader>
                        <DialogTitle className="text-xl font-semibold tracking-tight">{trade ? "Edit Trade" : "New Trade"}</DialogTitle>
                        <DialogDescription className="text-sm text-muted-foreground">
                            {trade ? "Update your trade details" : "Enter your trade details"}
                        </DialogDescription>
                    </DialogHeader>
                </div>

                <form onSubmit={handleSubmit} className="space-y-7 px-6 py-5">
                    {error && <div className="alert alert-danger" role="alert">{error}</div>}

                    <Section title="Trade">
                        <div className="grid gap-3 sm:grid-cols-[1.4fr_1fr_1.4fr]">
                            <Field label="Asset" htmlFor="asset">
                                <input id="asset" placeholder="e.g., BTC/USDT" value={form.asset} onChange={set("asset")} className="field !h-10 uppercase placeholder:normal-case" autoComplete="off" required />
                            </Field>
                            <Field label="Direction">
                                <Segmented
                                    name="Direction"
                                    value={form.direction}
                                    onChange={set("direction")}
                                    options={[
                                        { value: "long", label: "▲ Long", activeClass: "bg-success-soft text-success" },
                                        { value: "short", label: "▼ Short", activeClass: "bg-destructive-soft text-destructive" },
                                    ]}
                                />
                            </Field>
                            <Field label="Outcome" hint={statusTouched ? undefined : "Set automatically from prices"}>
                                <Segmented
                                    name="Outcome"
                                    value={form.status}
                                    onChange={(v) => { setStatusTouched(true); set("status")(v); }}
                                    options={[
                                        { value: "winner", label: "Win", activeClass: "bg-success-soft text-success" },
                                        { value: "loser", label: "Loss", activeClass: "bg-destructive-soft text-destructive" },
                                        { value: "breakeven", label: "BE", activeClass: "bg-warning-soft text-warning" },
                                    ]}
                                />
                            </Field>
                        </div>
                    </Section>

                    <Section title="Prices & risk">
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                            <Field label="Entry price" htmlFor="entry">
                                <input id="entry" type="number" step="any" inputMode="decimal" placeholder="0.00" value={form.entry} onChange={set("entry")} className="field num !h-10" required />
                            </Field>
                            <Field label="Exit price" htmlFor="exit">
                                <input id="exit" type="number" step="any" inputMode="decimal" placeholder="0.00" value={form.exit} onChange={set("exit")} className="field num !h-10" required />
                            </Field>
                            {numberField("stopLoss", "Stop loss", "Optional", "Enables R-multiple")}
                            {numberField("takeProfit", "Take profit", "Optional")}
                            {numberField("positionSize", "Position size", "Units / lots", "Multiplies price P&L")}
                            {numberField("pips", "Pips", "0", `× $${Number(profile?.pipValue ?? 1).toFixed(2)}/pip`, "1")}
                            {numberField("fees", "Fees & commission", "0")}
                            {numberField("actualPnl", "Actual P&L", "From broker", "Overrides the calculation")}
                            <div className="rounded-lg border border-border bg-surface px-3 py-2">
                                <div className="eyebrow">Preview</div>
                                {preview ? (
                                    <div className="mt-1 space-y-0.5 text-xs">
                                        <div className={`num text-sm font-semibold ${preview.pnl > 0 ? "text-success" : preview.pnl < 0 ? "text-destructive" : ""}`}>{formatMoney(preview.pnl, { sign: true })}</div>
                                        <div className="text-muted-foreground">R: <span className="num text-foreground">{formatR(preview.r)}</span>{preview.plannedRR ? <> · plan 1:<span className="num text-foreground">{preview.plannedRR.toFixed(2)}</span></> : null}</div>
                                    </div>
                                ) : (
                                    <div className="mt-1 text-xs text-subtle-foreground">Enter prices</div>
                                )}
                            </div>
                        </div>
                    </Section>

                    <Section title="Timing & context">
                        <div className="grid gap-3 sm:grid-cols-2">
                            <Field label="Opened" htmlFor="startDate">
                                <input id="startDate" type="datetime-local" value={form.startDate} onChange={set("startDate")} className="field !h-10" required />
                            </Field>
                            <Field label="Closed" htmlFor="endDate">
                                <input id="endDate" type="datetime-local" value={form.endDate} onChange={set("endDate")} className="field !h-10" required />
                            </Field>
                            <Field label="Setup / strategy" htmlFor="setup">
                                <input id="setup" list="known-setups" placeholder="e.g., Breakout retest" value={form.setup} onChange={set("setup")} className="field !h-10" autoComplete="off" maxLength={60} />
                                <datalist id="known-setups">{knownSetups.map((s) => <option key={s} value={s} />)}</datalist>
                            </Field>
                            <Field label="Session" htmlFor="session">
                                <select id="session" value={form.session} onChange={set("session")} className="field !h-10">
                                    <option value="">Not set</option>
                                    {SESSIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                                </select>
                            </Field>
                            <Field label="Emotion" htmlFor="emotion">
                                <select id="emotion" value={form.emotion} onChange={set("emotion")} className="field !h-10">
                                    <option value="">Not set</option>
                                    {EMOTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                                </select>
                            </Field>
                            <Field label="Confidence">
                                <div className="flex h-10 items-center gap-1" role="radiogroup" aria-label="Confidence">
                                    {[1, 2, 3, 4, 5].map((n) => (
                                        <button
                                            key={n}
                                            type="button"
                                            role="radio"
                                            aria-checked={form.confidence === n}
                                            aria-label={`${n} of 5`}
                                            onClick={() => set("confidence")(form.confidence === n ? 0 : n)}
                                            className="p-1"
                                        >
                                            <Star className={`h-5 w-5 transition-colors ${n <= form.confidence ? "fill-primary text-primary" : "text-subtle-foreground"}`} />
                                        </button>
                                    ))}
                                    <span className="ml-2 text-xs text-muted-foreground">{form.confidence ? `${form.confidence}/5` : "Not rated"}</span>
                                </div>
                            </Field>
                        </div>
                        <Field label="Mistakes">
                            <div className="flex flex-wrap gap-1.5">
                                {[...new Set([...COMMON_MISTAKES, ...form.mistakes])].map((m) => {
                                    const on = form.mistakes.includes(m);
                                    return (
                                        <button key={m} type="button" onClick={() => toggleMistake(m)} aria-pressed={on}
                                            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${on ? "border-destructive/40 bg-destructive-soft text-destructive" : "border-border text-muted-foreground hover:border-border-strong hover:text-foreground"}`}>
                                            {m}
                                        </button>
                                    );
                                })}
                                <div className="flex items-center gap-1">
                                    <input value={customMistake} onChange={(e) => setCustomMistake(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCustomMistake(); } }}
                                        placeholder="Add another…" maxLength={40} className="h-7 w-32 rounded-full border border-dashed border-border bg-transparent px-3 text-xs outline-none focus:border-primary" aria-label="Custom mistake" />
                                    {customMistake.trim() && <button type="button" onClick={addCustomMistake} className="btn btn-ghost btn-icon !h-7 !w-7" aria-label="Add mistake"><Plus /></button>}
                                </div>
                            </div>
                        </Field>
                    </Section>

                    {playbookSetup ? (
                        <Section title={`Plan · ${playbookSetup.name}`}>
                            {playbookSetup.rules.length > 0 ? (
                                <ul className="space-y-1.5">
                                    {playbookSetup.rules.map((rule) => {
                                        const on = form.rulesChecked.includes(rule);
                                        return (
                                            <li key={rule}>
                                                <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border px-3 py-2 text-sm hover:border-border-strong">
                                                    <input type="checkbox" className="mt-0.5 accent-[var(--primary)]" checked={on} onChange={() => toggleRule(rule)} />
                                                    <span className={on ? "" : "text-muted-foreground"}>{rule}</span>
                                                </label>
                                            </li>
                                        );
                                    })}
                                </ul>
                            ) : (
                                <p className="text-xs text-muted-foreground">This setup has no rules yet - add them on the Playbook page.</p>
                            )}
                            <PlanToggle value={form.followedPlan} onChange={(v) => { setPlanTouched(true); set("followedPlan")(v); }} auto={!planTouched} />
                        </Section>
                    ) : (
                        <Section title="Plan">
                            <PlanToggle value={form.followedPlan} onChange={(v) => { setPlanTouched(true); set("followedPlan")(v); }} />
                            {form.setup && <p className="text-[11px] text-subtle-foreground">"{form.setup}" isn't in your playbook yet - add it to get a rules checklist.</p>}
                        </Section>
                    )}

                    {warnings.length > 0 && (
                        <div className="alert alert-warning" role="status">
                            <AlertTriangle />
                            <ul className="space-y-0.5">{warnings.map((w) => <li key={w}>{w}</li>)}</ul>
                        </div>
                    )}

                    <Section title="Review">
                        <textarea id="review" placeholder="Enter your trade analysis, what went well, what could be improved..." value={form.review} onChange={set("review")} maxLength={5000}
                            className="field !h-auto min-h-[110px] py-2.5 text-sm leading-relaxed" />
                    </Section>

                    <Section title="Chart screenshots">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs text-muted-foreground">Tag new images as</span>
                            {TIMEFRAMES.map((tf) => (
                                <button key={tf} type="button" onClick={() => setCurrentTimeframe(tf)}
                                    className={`rounded-md border px-2 py-1 text-xs font-semibold ${currentTimeframe === tf ? "border-primary/50 bg-primary-soft text-primary" : "border-border text-muted-foreground hover:text-foreground"}`}>
                                    {tf}
                                </button>
                            ))}
                        </div>
                        <div
                            onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                            onDragLeave={() => setIsDragging(false)}
                            onDrop={(e) => { e.preventDefault(); setIsDragging(false); addFiles(e.dataTransfer.files); }}
                            className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors ${isDragging ? "border-primary bg-primary-soft" : "border-border bg-surface/50 hover:border-border-strong"}`}
                        >
                            <input ref={fileInputRef} type="file" accept="image/*" multiple onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} className="hidden" />
                            <Upload className="mx-auto h-6 w-6 text-subtle-foreground" />
                            <p className="mt-2 text-sm text-muted-foreground">
                                Drop images, paste (Ctrl+V) or{" "}
                                <button type="button" onClick={() => fileInputRef.current?.click()} className="font-medium text-primary hover:underline">browse files</button>
                            </p>
                        </div>
                        {!imagesLoaded && (
                            <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading existing screenshots…</p>
                        )}
                        {images.length > 0 && (
                            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                                {images.map((img, i) => (
                                    <div key={img.id || i} className="group relative overflow-hidden rounded-lg border border-border bg-muted">
                                        <img src={img.url} alt={`Chart ${img.timeframe}`} className="h-28 w-full object-cover" />
                                        <span className="absolute left-2 top-2 rounded-md bg-primary px-1.5 py-0.5 text-[11px] font-semibold text-primary-foreground">{img.timeframe}</span>
                                        <button type="button" onClick={() => setImages((prev) => prev.filter((_, idx) => idx !== i))}
                                            className="absolute right-2 top-2 rounded-md bg-destructive p-1 text-white opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100" aria-label="Remove image">
                                            <X className="h-3.5 w-3.5" />
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </Section>

                    <div className="sticky bottom-0 -mx-6 flex gap-3 border-t border-border bg-card/95 px-6 py-4 backdrop-blur">
                        <button type="button" onClick={() => onOpenChange(false)} className="btn btn-secondary flex-1" disabled={saving}>Cancel</button>
                        <button type="submit" className="btn btn-primary flex-1" disabled={saving}>
                            {saving && <Loader2 className="animate-spin" />}
                            {trade ? "Update" : "Create"}
                        </button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}

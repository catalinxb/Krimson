import { useMemo, useRef, useState } from "react";
import { Upload, FileSpreadsheet, Download, Loader2, AlertTriangle, CheckCircle2, ArrowLeft } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "./ui/dialog";
import { useTrades } from "../context/TradeContext";
import { useToast } from "./feedback";
import { parseCsv, guessMapping, rowsToTrades, IMPORT_FIELDS, CSV_TEMPLATE, downloadFile } from "../lib/csv";
import { formatMoney, getAdjustedPnl } from "../lib/tradeUtils";

const MAX_FILE_BYTES = 5 * 1024 * 1024;

export function ImportDialog({ open, onOpenChange }) {
    const { importTrades, profile } = useTrades();
    const { toast } = useToast();
    const fileRef = useRef(null);
    const [file, setFile] = useState(null);
    const [parsed, setParsed] = useState(null);
    const [mapping, setMapping] = useState({});
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [dragging, setDragging] = useState(false);

    const reset = () => { setFile(null); setParsed(null); setMapping({}); setError(""); setBusy(false); };
    const close = (v) => { if (!busy) { onOpenChange(v); if (!v) reset(); } };

    const readFile = async (f) => {
        setError("");
        if (!f) return;
        if (f.size > MAX_FILE_BYTES) return setError("That file is larger than 5 MB.");
        try {
            const { headers, rows } = parseCsv(await f.text());
            if (!headers.length || !rows.length) return setError("Couldn't find any rows in that file. Is it a CSV with a header row?");
            setFile(f);
            setParsed({ headers, rows });
            setMapping(guessMapping(headers));
        } catch {
            setError("Couldn't read that file.");
        }
    };

    const result = useMemo(() => (parsed ? rowsToTrades(parsed.rows, parsed.headers, mapping) : null), [parsed, mapping]);
    const missingRequired = IMPORT_FIELDS.filter((f) => f.required && !mapping[f.key]);

    const runImport = async () => {
        setBusy(true);
        setError("");
        try {
            const res = await importTrades(result.trades);
            const skipped = res.rejected + result.problems.length;
            toast({
                type: skipped ? "warning" : "success",
                title: `Imported ${res.imported} trade${res.imported === 1 ? "" : "s"}`,
                description: skipped ? `${skipped} row${skipped === 1 ? "" : "s"} skipped` : undefined,
            });
            close(false);
        } catch (err) {
            setError(err.message);
            setBusy(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={close}>
            <DialogContent className="bg-card border-border text-foreground sm:max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl">
                <DialogHeader>
                    <DialogTitle className="text-xl font-semibold tracking-tight">Import trades from CSV</DialogTitle>
                    <DialogDescription className="text-sm text-muted-foreground">
                        Works with broker exports (MT4/MT5, cTrader, TradingView, Binance…) or our template.
                    </DialogDescription>
                </DialogHeader>

                {error && <div className="alert alert-danger" role="alert"><AlertTriangle /> {error}</div>}

                {!parsed ? (
                    <div className="space-y-4">
                        <div
                            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                            onDragLeave={() => setDragging(false)}
                            onDrop={(e) => { e.preventDefault(); setDragging(false); readFile(e.dataTransfer.files?.[0]); }}
                            className={`rounded-xl border-2 border-dashed p-10 text-center transition-colors ${dragging ? "border-primary bg-primary-soft" : "border-border bg-surface/50"}`}
                        >
                            <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => readFile(e.target.files?.[0])} />
                            <FileSpreadsheet className="mx-auto h-8 w-8 text-subtle-foreground" />
                            <p className="mt-3 text-sm text-muted-foreground">
                                Drop a CSV here or{" "}
                                <button type="button" onClick={() => fileRef.current?.click()} className="font-medium text-primary hover:underline">choose a file</button>
                            </p>
                            <p className="mt-1 text-xs text-subtle-foreground">Max 5 MB · up to 2,000 trades per import</p>
                        </div>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => downloadFile("krimson-import-template.csv", CSV_TEMPLATE)}>
                            <Download /> Download a template
                        </button>
                    </div>
                ) : (
                    <div className="space-y-5">
                        <div className="flex items-center justify-between gap-3 text-sm">
                            <span className="flex items-center gap-2 text-muted-foreground"><Upload className="h-4 w-4" /> {file?.name} · {parsed.rows.length} rows</span>
                            <button type="button" className="btn btn-ghost btn-sm" onClick={reset}><ArrowLeft /> Choose another file</button>
                        </div>

                        <div>
                            <div className="eyebrow mb-2">Match your columns</div>
                            <div className="grid gap-2 sm:grid-cols-2">
                                {IMPORT_FIELDS.map((f) => (
                                    <label key={f.key} className="field !h-9 gap-2 !px-2.5 text-xs">
                                        <span className={`w-36 shrink-0 ${f.required && !mapping[f.key] ? "text-destructive" : "text-muted-foreground"}`}>
                                            {f.label}{f.required ? " *" : ""}
                                        </span>
                                        <select value={mapping[f.key] || ""} onChange={(e) => setMapping((m) => ({ ...m, [f.key]: e.target.value || undefined }))} className="!text-xs">
                                            <option value="">— not in file —</option>
                                            {parsed.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                                        </select>
                                    </label>
                                ))}
                            </div>
                            <p className="mt-2 text-[11px] text-subtle-foreground">
                                If your file has a profit column, map it to "Actual P&amp;L" so results match your broker exactly.
                            </p>
                        </div>

                        {missingRequired.length === 0 && result && (
                            <div>
                                <div className="mb-2 flex items-center justify-between">
                                    <div className="eyebrow">Preview</div>
                                    <div className="flex items-center gap-3 text-xs">
                                        <span className="flex items-center gap-1 text-success"><CheckCircle2 className="h-3.5 w-3.5" /> {result.trades.length} ready</span>
                                        {result.problems.length > 0 && <span className="flex items-center gap-1 text-warning"><AlertTriangle className="h-3.5 w-3.5" /> {result.problems.length} will be skipped</span>}
                                    </div>
                                </div>
                                <div className="overflow-x-auto rounded-lg border border-border">
                                    <table className="data-table w-full text-xs">
                                        <thead><tr className="text-left">{["Opened", "Asset", "Dir", "Entry", "Exit", "Size", "Net P&L"].map((h) => <th key={h} className="px-3 py-2">{h}</th>)}</tr></thead>
                                        <tbody>
                                            {result.trades.slice(0, 6).map((t, i) => {
                                                const pnl = getAdjustedPnl({ ...t, pnl: t.direction === "long" ? t.exit - t.entry : t.entry - t.exit }, profile);
                                                return (
                                                    <tr key={i} className="border-t border-border">
                                                        <td className="px-3 py-2">{new Date(t.startDate).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}</td>
                                                        <td className="px-3 py-2 font-medium">{t.asset}</td>
                                                        <td className="px-3 py-2">{t.direction}</td>
                                                        <td className="num px-3 py-2">{t.entry}</td>
                                                        <td className="num px-3 py-2">{t.exit}</td>
                                                        <td className="num px-3 py-2">{t.positionSize ?? "—"}</td>
                                                        <td className={`num px-3 py-2 font-semibold ${pnl >= 0 ? "text-success" : "text-destructive"}`}>{formatMoney(pnl, { sign: true })}</td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                                {result.problems.length > 0 && (
                                    <ul className="mt-2 max-h-24 overflow-y-auto text-[11px] text-warning">
                                        {result.problems.slice(0, 20).map((p) => <li key={p.row}>Row {p.row}: {p.message}</li>)}
                                    </ul>
                                )}
                            </div>
                        )}

                        <div className="flex gap-3 border-t border-border pt-4">
                            <button type="button" className="btn btn-secondary flex-1" onClick={() => close(false)} disabled={busy}>Cancel</button>
                            <button type="button" className="btn btn-primary flex-1" onClick={runImport}
                                disabled={busy || missingRequired.length > 0 || !result?.trades.length || result.trades.length > 2000}>
                                {busy ? <><Loader2 className="animate-spin" /> Importing…</> : `Import ${result?.trades.length || 0} trades`}
                            </button>
                        </div>
                        {missingRequired.length > 0 && (
                            <p className="text-xs text-destructive">Map the required columns: {missingRequired.map((f) => f.label).join(", ")}</p>
                        )}
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}

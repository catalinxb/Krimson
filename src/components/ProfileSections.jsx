// Extra sections for the profile page: account & risk rules, email verification,
// signed-in devices, and data export / account deletion.
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Wallet, ShieldAlert, Mail, MailCheck, Monitor, Smartphone, LogOut, Download, Trash2, Loader2, AlertTriangle, Lock } from "lucide-react";
import { useTrades } from "../context/TradeContext";
import { useAuth } from "../context/AuthContext";
import { useConfirm, useToast } from "./feedback";
import { Panel, Spinner } from "./kit";
import { downloadFile } from "../lib/csv";
import { computeTradeStats, formatMoney, formatPct } from "../lib/tradeUtils";

const toInput = (v) => (v == null ? "" : String(v));
const toNumberOrNull = (v) => (v === "" || v == null ? null : Number(v));

function NumberField({ id, label, hint, prefix, suffix, value, onChange, step = "any", min }) {
    return (
        <div>
            <label htmlFor={id} className="field-label">{label}</label>
            <div className="field">
                {prefix && <span className="text-sm text-subtle-foreground">{prefix}</span>}
                <input id={id} type="number" inputMode="decimal" step={step} min={min} value={value} onChange={(e) => onChange(e.target.value)} placeholder="Not set" className="num" />
                {suffix && <span className="text-xs text-subtle-foreground">{suffix}</span>}
            </div>
            {hint && <p className="mt-1.5 text-[11px] text-subtle-foreground">{hint}</p>}
        </div>
    );
}

/* ----------------------------- Account & risk ----------------------------- */
export function AccountRiskSection() {
    const { profile, saveProfile, trades } = useTrades();
    const { toast } = useToast();
    const fields = ["startingBalance", "dailyLossLimit", "maxTradesPerDay", "monthlyTarget", "maxRiskPct"];
    const [form, setForm] = useState(() => Object.fromEntries(fields.map((k) => [k, toInput(profile[k])])));
    const [saving, setSaving] = useState(false);
    const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

    const stats = computeTradeStats(trades, { ...profile, startingBalance: toNumberOrNull(form.startingBalance) });

    const submit = async (e) => {
        e.preventDefault();
        const patch = Object.fromEntries(fields.map((k) => [k, toNumberOrNull(form[k])]));
        if (patch.maxTradesPerDay != null) patch.maxTradesPerDay = Math.round(patch.maxTradesPerDay);
        for (const [k, v] of Object.entries(patch)) {
            if (v != null && (!Number.isFinite(v) || v < 0)) return toast({ type: "error", title: "Check your numbers", description: `${k} must be a positive number` });
        }
        setSaving(true);
        try {
            await saveProfile(patch);
            toast({ type: "success", title: "Account & risk rules saved" });
        } catch (err) {
            toast({ type: "error", title: "Couldn't save", description: err.message });
        } finally {
            setSaving(false);
        }
    };

    return (
        <form onSubmit={submit} className="space-y-6">
            <Panel title="Account" description="Used for balance, % return and drawdown as a share of your account" icon={Wallet}>
                <div className="grid gap-4 sm:grid-cols-2">
                    <NumberField id="startingBalance" label="Starting balance" prefix="$" value={form.startingBalance} onChange={set("startingBalance")} min="0"
                        hint="The account size before your first logged trade." />
                    <div className="rounded-lg border border-border bg-surface p-3 text-sm">
                        <div className="eyebrow">Preview</div>
                        {stats.balance != null ? (
                            <div className="mt-1 space-y-0.5">
                                <div>Balance <span className="num font-semibold">{formatMoney(stats.balance)}</span></div>
                                <div className="text-muted-foreground">Return <span className="num">{formatPct(stats.returnPct, { sign: true })}</span> · Max drawdown <span className="num">{formatPct(stats.maxDrawdownPct)}</span></div>
                            </div>
                        ) : <div className="mt-1 text-muted-foreground">Enter a starting balance to see % stats.</div>}
                    </div>
                </div>
            </Panel>

            <Panel title="Risk rules" description="The terminal warns you when you break these" icon={ShieldAlert}>
                <div className="grid gap-4 sm:grid-cols-2">
                    <NumberField id="dailyLossLimit" label="Daily loss limit" prefix="$" value={form.dailyLossLimit} onChange={set("dailyLossLimit")} min="0"
                        hint="Stop trading for the day once you're down this much." />
                    <NumberField id="maxTradesPerDay" label="Max trades per day" value={form.maxTradesPerDay} onChange={set("maxTradesPerDay")} step="1" min="1"
                        hint="Helps prevent overtrading." />
                    <NumberField id="maxRiskPct" label="Max risk per trade" suffix="% of account" value={form.maxRiskPct} onChange={set("maxRiskPct")} min="0"
                        hint="Needs a starting balance and a stop loss on each trade." />
                    <NumberField id="monthlyTarget" label="Monthly profit target" prefix="$" value={form.monthlyTarget} onChange={set("monthlyTarget")} min="0" />
                </div>
            </Panel>

            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? <><Loader2 className="animate-spin" /> Saving…</> : "Save account & risk rules"}</button>
        </form>
    );
}

/* ----------------------------- Email verification ----------------------------- */
export function EmailVerificationPanel() {
    const { currentUser, resendVerification } = useAuth();
    const { toast } = useToast();
    const [busy, setBusy] = useState(false);
    const [devLink, setDevLink] = useState(currentUser?.devVerifyUrl || null);

    const resend = async () => {
        setBusy(true);
        try {
            const res = await resendVerification();
            if (res.devVerifyUrl) setDevLink(res.devVerifyUrl);
            toast({ type: "success", title: res.alreadyVerified ? "Already verified" : "Verification email sent", description: currentUser?.email });
        } catch (err) {
            toast({ type: "error", title: "Couldn't send email", description: err.message });
        } finally {
            setBusy(false);
        }
    };

    const verified = Boolean(currentUser?.emailVerified);
    return (
        <Panel title="Email address" description={currentUser?.email} icon={verified ? MailCheck : Mail}
            actions={<span className={`badge ${verified ? "badge-success" : "badge-warning"}`}>{verified ? "Verified" : "Not verified"}</span>}>
            {verified ? (
                <p className="text-sm text-muted-foreground">Your email is confirmed, so you can reset your password by email.</p>
            ) : (
                <div className="space-y-3">
                    <p className="text-sm text-muted-foreground">Confirm your email so you can recover your account if you lose your password.</p>
                    <button className="btn btn-secondary btn-sm" onClick={resend} disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Mail />} Send verification email</button>
                    {devLink && (
                        <p className="rounded-lg border border-dashed border-border p-2.5 text-xs text-muted-foreground">
                            Development mode (no email server): <a href={devLink} className="font-medium text-primary hover:underline">open the verification link</a>
                        </p>
                    )}
                </div>
            )}
        </Panel>
    );
}

/* ----------------------------- Devices ----------------------------- */
function describeAgent(ua = "") {
    const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
    const os = /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "macOS" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Linux/.test(ua) ? "Linux" : "Unknown OS";
    return { label: `${browser} on ${os}`, mobile: /Mobile|Android|iPhone/.test(ua) };
}

export function DevicesPanel() {
    const { getSessions, revokeSession, revokeOtherSessions } = useAuth();
    const confirm = useConfirm();
    const { toast } = useToast();
    const [sessions, setSessions] = useState(null);

    const load = useCallback(() => getSessions().then(setSessions).catch(() => setSessions([])), [getSessions]);
    useEffect(() => { load(); }, [load]);

    const others = (sessions || []).filter((s) => !s.isCurrent);

    const signOutOthers = async () => {
        if (!(await confirm({ title: "Sign out all other devices?", message: "Other browsers and phones will need to sign in again.", confirmLabel: "Sign them out" }))) return;
        try {
            const res = await revokeOtherSessions();
            toast({ type: "success", title: `Signed out ${res.revoked} device${res.revoked === 1 ? "" : "s"}` });
            load();
        } catch (err) {
            toast({ type: "error", title: "Couldn't sign out devices", description: err.message });
        }
    };

    const signOutOne = async (s) => {
        try {
            await revokeSession(s.id);
            toast({ type: "success", title: "Device signed out" });
            load();
        } catch (err) {
            toast({ type: "error", title: "Couldn't sign out device", description: err.message });
        }
    };

    return (
        <Panel title="Signed-in devices" description="Where your account is currently signed in" icon={Monitor}
            actions={others.length > 0 && <button className="btn btn-danger btn-sm" onClick={signOutOthers}><LogOut /> Sign out others</button>}>
            {sessions == null ? <Spinner /> : sessions.length === 0 ? (
                <p className="text-sm text-muted-foreground">No active sessions found.</p>
            ) : (
                <ul className="divide-y divide-border">
                    {sessions.map((s) => {
                        const agent = describeAgent(s.userAgent || "");
                        const Icon = agent.mobile ? Smartphone : Monitor;
                        return (
                            <li key={s.id} className="flex items-center justify-between gap-3 py-3">
                                <div className="flex min-w-0 items-center gap-3">
                                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"><Icon className="h-4 w-4" /></span>
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2 text-sm font-medium">
                                            {agent.label}
                                            {s.isCurrent && <span className="badge badge-success !h-5">This device</span>}
                                        </div>
                                        <div className="truncate text-xs text-muted-foreground">
                                            {s.ipAddress || "Unknown IP"} · active {new Date(s.lastActivity).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
                                        </div>
                                    </div>
                                </div>
                                {!s.isCurrent && <button className="btn btn-ghost btn-sm hover:!text-destructive" onClick={() => signOutOne(s)}>Sign out</button>}
                            </li>
                        );
                    })}
                </ul>
            )}
        </Panel>
    );
}

/* ----------------------------- Your data ----------------------------- */
export function YourDataSection() {
    const { exportAccount, deleteAccount, currentUser } = useAuth();
    const { trades, profile } = useTrades();
    const navigate = useNavigate();
    const { toast } = useToast();
    const [exporting, setExporting] = useState(false);
    const [password, setPassword] = useState("");
    const [confirmText, setConfirmText] = useState("");
    const [deleting, setDeleting] = useState(false);
    const [error, setError] = useState("");

    const doExport = async () => {
        setExporting(true);
        try {
            const data = await exportAccount();
            downloadFile(`krimson-export-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2), "application/json");
            toast({ type: "success", title: "Export downloaded", description: `${data.trades.length} trades, ${data.journal.length} journal entries` });
        } catch (err) {
            toast({ type: "error", title: "Export failed", description: err.message });
        } finally {
            setExporting(false);
        }
    };

    const doDelete = async (e) => {
        e.preventDefault();
        setError("");
        setDeleting(true);
        try {
            await deleteAccount(password);
            navigate("/", { replace: true });
        } catch (err) {
            setError(err.message);
            setDeleting(false);
        }
    };

    return (
        <div className="space-y-6">
            <Panel title="Export your data" description="Everything we store about you, as a JSON file" icon={Download}>
                <p className="text-sm text-muted-foreground">
                    Includes your profile, {trades.length} trades (with notes and screenshots), playbook and journal.
                    For a spreadsheet of your trades, use <strong>Export</strong> on the terminal instead.
                </p>
                <button className="btn btn-secondary mt-4" onClick={doExport} disabled={exporting}>{exporting ? <Loader2 className="animate-spin" /> : <Download />} Download JSON export</button>
            </Panel>

            <Panel title="Delete account" description="Permanently remove your account and all of its data" icon={Trash2} className="!border-destructive/40">
                <div className="alert alert-danger mb-4"><AlertTriangle /> This deletes {trades.length} trades ({formatMoney(computeTradeStats(trades, profile).totalPnL, { sign: true })}), notes, screenshots, your playbook and journal. It can't be undone - export first if you want a copy.</div>
                <form onSubmit={doDelete} className="max-w-md space-y-3">
                    {error && <div className="alert alert-danger" role="alert"><AlertTriangle /> {error}</div>}
                    <div>
                        <label htmlFor="delete-password" className="field-label">Your password</label>
                        <div className="field"><Lock /><input id="delete-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
                    </div>
                    <div>
                        <label htmlFor="delete-confirm" className="field-label">Type <strong className="text-foreground">DELETE</strong> to confirm</label>
                        <input id="delete-confirm" className="field !h-10" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" />
                    </div>
                    <button type="submit" className="btn bg-destructive text-white hover:opacity-90" disabled={deleting || confirmText !== "DELETE" || !password}>
                        {deleting ? <Loader2 className="animate-spin" /> : <Trash2 />} Delete my account
                    </button>
                    <p className="text-[11px] text-subtle-foreground">Signed in as {currentUser?.email}</p>
                </form>
            </Panel>
        </div>
    );
}

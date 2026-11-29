import { useState, useEffect } from "react";
import { User, Mail, SlidersHorizontal, Shield, Lock, QrCode, Copy, Check, Eye, EyeOff, AlertTriangle, Moon, Sun, CheckCircle2, KeyRound, Loader2, Wallet, Database } from "lucide-react";
import { useTrades } from "../context/TradeContext";
import { useTheme } from "../context/ThemeContext";
import { useAuth } from "../context/AuthContext";
import { PageHeader, Panel } from "../components/kit";
import { useSearchParams } from "react-router-dom";
import { AccountRiskSection, EmailVerificationPanel, DevicesPanel, YourDataSection } from "../components/ProfileSections";

function Message({ msg }) {
  if (!msg?.text) return null;
  const cls = msg.type === "error" ? "alert-danger" : msg.type === "warning" ? "alert-warning" : "alert-success";
  return <div className={`alert ${cls}`} role="status">{msg.type === "error" ? <AlertTriangle /> : <CheckCircle2 />} {msg.text}</div>;
}

function PasswordField({ id, label, value, onChange, show, onToggle, placeholder, autoComplete }) {
  return (
    <div>
      <label htmlFor={id} className="field-label">{label}</label>
      <div className="field">
        <Lock />
        <input id={id} type={show ? "text" : "password"} value={value} onChange={onChange} placeholder={placeholder} autoComplete={autoComplete} />
        <button type="button" onClick={onToggle} className="text-subtle-foreground hover:text-foreground" aria-label={show ? "Hide password" : "Show password"}>
          {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
}

export function ProfilePage() {
  const { profile, saveProfile } = useTrades();
  const { theme, saveTheme } = useTheme();
  const { currentUser, get2FAStatus, setup2FA, verify2FA, disable2FA, changePassword } = useAuth();

  const [form, setForm] = useState({
    displayName: currentUser?.profile?.displayName || currentUser?.username || profile?.displayName || "Anon Trader",
    email: currentUser?.email || profile?.email || "",
    pipValue: profile?.pipValue ?? 1,
  });
  const [selectedTheme, setSelectedTheme] = useState(theme || "dark");
  const [profileMsg, setProfileMsg] = useState(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const SECTIONS = ["profile", "risk", "security", "data"];
  const activeSection = SECTIONS.includes(searchParams.get("section")) ? searchParams.get("section") : "profile";
  const setActiveSection = (id) => setSearchParams(id === "profile" ? {} : { section: id }, { replace: true });

  // 2FA
  const [twoFAStatus, setTwoFAStatus] = useState({ isEnabled: false, method: null });
  const [show2FASetup, setShow2FASetup] = useState(false);
  const [twoFASetupData, setTwoFASetupData] = useState(null);
  const [verifyCode, setVerifyCode] = useState("");
  const [backupCodes, setBackupCodes] = useState([]);
  const [showBackupCodes, setShowBackupCodes] = useState(false);
  const [copiedCode, setCopiedCode] = useState(null);
  const [isLoading2FA, setIsLoading2FA] = useState(false);
  const [twoFAMsg, setTwoFAMsg] = useState(null);
  const [disablePrompt, setDisablePrompt] = useState(false);
  const [disablePassword, setDisablePassword] = useState("");

  // Password
  const [passwordForm, setPasswordForm] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const [showPasswords, setShowPasswords] = useState({ current: false, new: false, confirm: false });
  const [passwordMessage, setPasswordMessage] = useState(null);
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  // Pick up server values (e.g. once the profile loads) unless the user is mid-edit
  const [dirty, setDirty] = useState(false);
  const serverName = currentUser?.profile?.displayName || currentUser?.username;
  useEffect(() => {
    if (dirty || !currentUser) return;
    setForm((prev) => ({
      ...prev,
      displayName: serverName || prev.displayName,
      email: currentUser.email || prev.email,
      pipValue: profile?.pipValue ?? prev.pipValue,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, serverName, profile?.pipValue, dirty]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    get2FAStatus().then((status) => setTwoFAStatus(status || { isEnabled: false, method: null })).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleChange = (key) => (event) => {
    const value = key === "pipValue" ? parseFloat(event.target.value) : event.target.value;
    setForm((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setProfileMsg(null);
    try {
      await saveProfile({
        displayName: (form.displayName || "").trim() || "Anon Trader",
        pipValue: Number.isFinite(form.pipValue) && form.pipValue > 0 ? form.pipValue : 1,
        theme: selectedTheme,
      });
      saveTheme(selectedTheme);
      setDirty(false);
      setProfileMsg({ type: "success", text: "Profile saved to your account." });
      window.setTimeout(() => setProfileMsg(null), 2500);
    } catch (err) {
      setProfileMsg({ type: "error", text: "Couldn't save profile: " + err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleSetup2FA = async () => {
    setIsLoading2FA(true);
    setTwoFAMsg(null);
    try {
      const data = await setup2FA("totp");
      setTwoFASetupData(data);
      setBackupCodes(data.backupCodes || []);
      setShow2FASetup(true);
    } catch (err) {
      setTwoFAMsg({ type: "error", text: "Failed to set up 2FA: " + err.message });
    } finally {
      setIsLoading2FA(false);
    }
  };

  const handleVerify2FA = async () => {
    try {
      await verify2FA(verifyCode);
      setTwoFAStatus({ isEnabled: true, method: "totp" });
      setShow2FASetup(false);
      setShowBackupCodes(true);
      setVerifyCode("");
      setTwoFAMsg({ type: "success", text: "2FA enabled. Save your backup codes below." });
    } catch (err) {
      setTwoFAMsg({ type: "error", text: "Verification failed: " + err.message });
    }
  };

  const handleDisable2FA = async (e) => {
    e.preventDefault();
    if (!disablePassword) return;
    try {
      await disable2FA(disablePassword);
      setTwoFAStatus({ isEnabled: false, method: null });
      setDisablePrompt(false);
      setDisablePassword("");
      setTwoFAMsg({ type: "warning", text: "Two-factor authentication has been disabled." });
    } catch (err) {
      setTwoFAMsg({ type: "error", text: "Failed to disable 2FA: " + err.message });
    }
  };

  const copy = (value, key = value) => {
    navigator.clipboard?.writeText(value);
    setCopiedCode(key);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setPasswordMessage(null);
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      return setPasswordMessage({ text: "New passwords don't match", type: "error" });
    }
    if (passwordForm.newPassword.length < 8) {
      return setPasswordMessage({ text: "Password must be at least 8 characters", type: "error" });
    }
    setIsChangingPassword(true);
    try {
      await changePassword(passwordForm.currentPassword, passwordForm.newPassword);
      setPasswordMessage({ text: "Password changed successfully!", type: "success" });
      setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
    } catch (err) {
      setPasswordMessage({ text: err.message || "Failed to change password", type: "error" });
    } finally {
      setIsChangingPassword(false);
    }
  };

  const toggleShow = (key) => () => setShowPasswords((prev) => ({ ...prev, [key]: !prev[key] }));
  const roles = currentUser?.roles?.length ? currentUser.roles : [];

  const tabs = [
    { id: "profile", label: "Profile", icon: User },
    { id: "risk", label: "Account & risk", icon: Wallet },
    { id: "security", label: "Security", icon: Shield },
    { id: "data", label: "Your data", icon: Database },
  ];

  return (
    <div>
      <PageHeader eyebrow="Account" title="Profile settings" description="Manage your profile, preferences and account security." />

      <div className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
        {/* Sidebar */}
        <aside className="space-y-4">
          <div className="panel p-5">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-foreground text-lg font-semibold shadow-[0_6px_20px_-6px_var(--primary-glow)]">
                {(form.displayName || "K").slice(0, 1).toUpperCase()}
              </span>
              <div className="min-w-0">
                <div className="font-semibold truncate">{form.displayName}</div>
                <div className="text-xs text-muted-foreground truncate">{form.email || "No email"}</div>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-1.5">
              {roles.length ? roles.map((r) => (
                <span key={r.name} className={`badge ${r.name === "admin" ? "badge-primary" : "badge-neutral"}`}>{r.name}</span>
              )) : <span className="badge badge-neutral">trader</span>}
              <span className={`badge ${twoFAStatus.isEnabled ? "badge-success" : "badge-neutral"}`}>2FA {twoFAStatus.isEnabled ? "on" : "off"}</span>
            </div>
          </div>
          <nav className="panel p-1.5 flex lg:flex-col gap-1 overflow-x-auto">
            {tabs.map(({ id, label, icon: Icon }) => (
              <button key={id} onClick={() => setActiveSection(id)} className={`nav-link flex-1 lg:flex-none justify-start ${activeSection === id ? "active" : ""}`}>
                <Icon /> {label}
              </button>
            ))}
          </nav>
        </aside>

        {/* Content */}
        {activeSection === "risk" ? (
          <AccountRiskSection />
        ) : activeSection === "data" ? (
          <YourDataSection />
        ) : activeSection === "profile" ? (
          <form onSubmit={handleSubmit} className="space-y-6">
            <Panel title="Personal information" description="How you appear across the app" icon={User}>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="displayName" className="field-label">Display name</label>
                  <div className="field">
                    <User />
                    <input id="displayName" value={form.displayName} onChange={handleChange("displayName")} placeholder="Trader alias" />
                  </div>
                </div>
                <div>
                  <label className="field-label">Email</label>
                  <div className="field field-static">
                    <Mail />
                    <span className="truncate text-sm">{form.email || "Not set"}</span>
                  </div>
                  <p className="mt-1.5 text-xs text-subtle-foreground">Email is linked to your login and can't be changed here.</p>
                </div>
              </div>
            </Panel>

            <Panel title="Trading preferences" description="Used to calculate real P&L from pip results" icon={SlidersHorizontal}>
              <div className="max-w-xs">
                <label htmlFor="pipValue" className="field-label">Pip value</label>
                <div className="field">
                  <span className="text-subtle-foreground text-sm">$</span>
                  <input id="pipValue" type="number" step="0.01" min="0.01" value={form.pipValue} onChange={handleChange("pipValue")} placeholder="1.00" className="num" />
                  <span className="text-xs text-subtle-foreground">per pip</span>
                </div>
              </div>
              <p className="mt-3 text-xs text-muted-foreground">Example: at $10/pip, a +5 pip trade shows as +$50.00.</p>
            </Panel>

            <Panel title="Appearance" description="Applies to the entire application" icon={selectedTheme === "light" ? Sun : Moon}>
              <div className="grid grid-cols-2 gap-3 max-w-md">
                {[
                  { id: "dark", label: "Dark", icon: Moon, preview: "bg-[#09090b]" },
                  { id: "light", label: "Light", icon: Sun, preview: "bg-[#f7f7f8]" },
                ].map(({ id, label, icon: Icon, preview }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSelectedTheme(id)}
                    className={`rounded-xl border p-3 text-left transition-colors ${selectedTheme === id ? "border-primary ring-2 ring-primary/20" : "border-border hover:border-border-strong"}`}
                    aria-pressed={selectedTheme === id}
                  >
                    <div className={`h-16 rounded-lg border border-border ${preview} flex items-end gap-1 p-2`}>
                      <span className="h-3 w-8 rounded bg-[#dc2626]" />
                      <span className="h-3 w-5 rounded bg-zinc-500/40" />
                    </div>
                    <div className="mt-2 flex items-center gap-2 text-sm font-medium"><Icon className="h-4 w-4" /> {label}</div>
                  </button>
                ))}
              </div>
            </Panel>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? <><Loader2 className="animate-spin" /> Saving…</> : "Save profile"}</button>
              <Message msg={profileMsg} />
            </div>
          </form>
        ) : (
          <div className="space-y-6">
            <EmailVerificationPanel />
            <Message msg={twoFAMsg} />

            <Panel
              title="Two-factor authentication"
              description="Require a code from your authenticator app at sign-in"
              icon={QrCode}
              actions={<span className={`badge ${twoFAStatus.isEnabled ? "badge-success" : "badge-neutral"}`}>{twoFAStatus.isEnabled ? "Enabled" : "Disabled"}</span>}
            >
              {twoFAStatus.isEnabled ? (
                <div className="space-y-4">
                  <p className="text-sm text-muted-foreground">
                    2FA is <strong className="text-success">enabled</strong> using {twoFAStatus.method?.toUpperCase() || "TOTP"}. You'll be asked for a code each time you sign in.
                  </p>
                  {disablePrompt ? (
                    <form onSubmit={handleDisable2FA} className="flex flex-col gap-3 sm:flex-row sm:items-end">
                      <div className="flex-1 max-w-sm">
                        <PasswordField id="disable2fa" label="Confirm your password" value={disablePassword} onChange={(e) => setDisablePassword(e.target.value)} show={showPasswords.current} onToggle={toggleShow("current")} autoComplete="current-password" />
                      </div>
                      <button type="submit" className="btn btn-danger" disabled={!disablePassword}>Disable 2FA</button>
                      <button type="button" className="btn btn-ghost" onClick={() => { setDisablePrompt(false); setDisablePassword(""); }}>Cancel</button>
                    </form>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {backupCodes.length > 0 && <button onClick={() => setShowBackupCodes(true)} className="btn btn-secondary">View backup codes</button>}
                      <button onClick={() => setDisablePrompt(true)} className="btn btn-danger">Disable 2FA</button>
                    </div>
                  )}
                </div>
              ) : show2FASetup && twoFASetupData ? (
                <div className="grid gap-6 md:grid-cols-[auto_1fr] md:items-center">
                  <div className="mx-auto rounded-xl bg-white p-3">
                    <img
                      src={twoFASetupData.qrCodeDataUrl}
                      alt="2FA QR code"
                      className="h-44 w-44"
                    />
                  </div>
                  <div className="space-y-4">
                    <ol className="space-y-1.5 text-sm text-muted-foreground list-decimal pl-4">
                      <li>Scan the QR code with Google Authenticator, 1Password or Authy.</li>
                      <li>Enter the 6-digit code it shows below.</li>
                    </ol>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      Secret: <code className="num rounded bg-muted px-2 py-1 text-foreground">{twoFASetupData.secret}</code>
                      <button type="button" onClick={() => copy(twoFASetupData.secret, "secret")} className="btn btn-ghost btn-icon !h-7 !w-7" aria-label="Copy secret">
                        {copiedCode === "secret" ? <Check className="text-success" /> : <Copy />}
                      </button>
                    </div>
                    <div className="field max-w-[220px]">
                      <KeyRound />
                      <input
                        inputMode="numeric"
                        value={verifyCode}
                        onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                        placeholder="000000"
                        className="num tracking-[0.4em]"
                        aria-label="Verification code"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button onClick={handleVerify2FA} disabled={verifyCode.length !== 6} className="btn btn-primary">Verify & enable</button>
                      <button onClick={() => setShow2FASetup(false)} className="btn btn-ghost">Cancel</button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm text-muted-foreground max-w-lg">Protect your account with a second factor. Even if your password leaks, nobody can sign in without your phone.</p>
                  <button onClick={handleSetup2FA} disabled={isLoading2FA} className="btn btn-primary shrink-0">
                    {isLoading2FA ? <><Loader2 className="animate-spin" /> Setting up…</> : "Set up 2FA"}
                  </button>
                </div>
              )}
            </Panel>

            {showBackupCodes && backupCodes.length > 0 && (
              <Panel title="Backup recovery codes" description="Each code works once if you lose your authenticator" icon={AlertTriangle} className="!border-warning/40">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
                  {backupCodes.map((code) => (
                    <button key={code} onClick={() => copy(code)} className="flex items-center justify-between gap-2 rounded-lg bg-muted px-3 py-2 num text-sm hover:bg-accent">
                      <span>{code}</span>
                      {copiedCode === code ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5 text-subtle-foreground" />}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <button onClick={() => copy(backupCodes.join("\n"), "all")} className="btn btn-outline-primary btn-sm">{copiedCode === "all" ? "Copied!" : "Copy all"}</button>
                  <button onClick={() => setShowBackupCodes(false)} className="btn btn-ghost btn-sm">Close</button>
                </div>
              </Panel>
            )}

            <Panel title="Change password" description="Use at least 8 characters" icon={Lock}>
              <form onSubmit={handlePasswordChange} className="space-y-4 max-w-md">
                <PasswordField id="currentPassword" label="Current password" value={passwordForm.currentPassword} onChange={(e) => setPasswordForm((p) => ({ ...p, currentPassword: e.target.value }))} show={showPasswords.current} onToggle={toggleShow("current")} placeholder="Current password" autoComplete="current-password" />
                <PasswordField id="newPassword" label="New password" value={passwordForm.newPassword} onChange={(e) => setPasswordForm((p) => ({ ...p, newPassword: e.target.value }))} show={showPasswords.new} onToggle={toggleShow("new")} placeholder="New password" autoComplete="new-password" />
                <PasswordField id="confirmPassword" label="Confirm new password" value={passwordForm.confirmPassword} onChange={(e) => setPasswordForm((p) => ({ ...p, confirmPassword: e.target.value }))} show={showPasswords.confirm} onToggle={toggleShow("confirm")} placeholder="Repeat new password" autoComplete="new-password" />
                <Message msg={passwordMessage} />
                <button type="submit" disabled={isChangingPassword} className="btn btn-primary">
                  {isChangingPassword ? <><Loader2 className="animate-spin" /> Changing…</> : "Change password"}
                </button>
              </form>
            </Panel>

            <DevicesPanel />
          </div>
        )}
      </div>
    </div>
  );
}

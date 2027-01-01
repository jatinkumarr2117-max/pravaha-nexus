import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import axios from "axios";
import { Activity, ArrowLeft, ArrowRight, CheckCircle2, KeyRound, LogOut, Mail, ShieldCheck, UserRound } from "lucide-react";
import { motion } from "framer-motion";

const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || "http://127.0.0.1:8000" });
api.interceptors.request.use(config => {
  const token = localStorage.getItem("pravaha_access_token") || sessionStorage.getItem("pravaha_access_token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

type User = { id: string; email: string; full_name: string; role: string; created_at?: string; last_login?: string | null };
type Props = { mode: "profile" | "security"; onBack: () => void; onLogout: () => void };

function Shell({ title, eyebrow, children, onBack }: { title: string; eyebrow: string; children: ReactNode; onBack: () => void }) {
  return <main className="nx-account-shell">
    <header className="nx-account-topbar">
      <a className="nx-account-brand" href="/overview"><span><Activity size={19}/></span> PRAVAHA <i>/</i> NEXUS</a>
      <button className="nx-account-back" onClick={onBack}><ArrowLeft size={16}/> Back to workspace</button>
    </header>
    <motion.section className="nx-account-page" initial={{opacity:0,y:14}} animate={{opacity:1,y:0}} transition={{duration:.32}}>
      <div className="nx-account-heading"><span>{eyebrow}</span><h1>{title}</h1></div>
      {children}
    </motion.section>
  </main>;
}

export default function AccountCenter({ mode, onBack, onLogout }: Props) {
  const [user, setUser] = useState<User | null>(null);
  const [name, setName] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    api.get("/api/auth/me").then(r => { setUser(r.data); setName(r.data.full_name || ""); })
      .catch(() => setError("Your session could not be verified. Please sign in again."));
  }, []);

  const saveProfile = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const r = await api.patch("/api/auth/me", { full_name: name.trim() });
      setUser(r.data); setNotice("Your profile has been updated.");
    } catch (e: any) { setError(e?.response?.data?.detail || "Profile update failed."); }
    finally { setBusy(false); }
  };

  const changePassword = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    if (newPassword !== confirmPassword) { setError("The new passwords do not match."); setBusy(false); return; }
    try {
      await api.post("/api/auth/change-password", { current_password: currentPassword, new_password: newPassword });
      setNotice("Password changed. Please sign in again with your new password.");
      window.setTimeout(onLogout, 900);
    } catch (e: any) { setError(e?.response?.data?.detail || "Password change failed."); }
    finally { setBusy(false); }
  };

  return <Shell title={mode === "profile" ? "Account settings" : "Security & access"} eyebrow="IDENTITY / WORKSPACE" onBack={onBack}>
    <div className="nx-account-layout">
      <aside className="nx-account-nav">
        <a className={mode === "profile" ? "active" : ""} href="/account"><UserRound size={17}/> Profile</a>
        <a className={mode === "security" ? "active" : ""} href="/account/security"><ShieldCheck size={17}/> Security</a>
        <a href="/logout"><LogOut size={17}/> Sign out</a>
      </aside>
      <section className="nx-account-card">
        {mode === "profile" ? <>
          <div className="nx-account-card-head"><span className="nx-account-icon"><UserRound size={20}/></span><div><h2>Personal profile</h2><p>Manage the identity displayed in your workspace.</p></div></div>
          <div className="nx-account-identity"><div className="nx-account-avatar">{(user?.full_name || "PN").split(" ").map(x=>x[0]).slice(0,2).join("").toUpperCase()}</div><div><b>{user?.full_name || "Loading profile"}</b><span>{user?.role || "Workspace member"}</span></div></div>
          <form className="nx-account-form" onSubmit={saveProfile}>
            <label>FULL NAME<input value={name} onChange={e=>setName(e.target.value)} minLength={2} maxLength={100} required/></label>
            <label>ACCOUNT EMAIL<div className="nx-account-readonly"><Mail size={16}/>{user?.email || "Loading email"}<span>Managed identity</span></div></label>
            <button className="nx-account-primary" disabled={busy || !user}>{busy ? "Saving…" : "Save profile"}<ArrowRight size={16}/></button>
          </form>
        </> : <>
          <div className="nx-account-card-head"><span className="nx-account-icon"><KeyRound size={20}/></span><div><h2>Change password</h2><p>Use a strong password that is unique to PRAVAHA NEXUS.</p></div></div>
          <form className="nx-account-form" onSubmit={changePassword}>
            <label>CURRENT PASSWORD<input type="password" value={currentPassword} onChange={e=>setCurrentPassword(e.target.value)} autoComplete="current-password" required/></label>
            <label>NEW PASSWORD<input type="password" value={newPassword} onChange={e=>setNewPassword(e.target.value)} minLength={12} autoComplete="new-password" required/><small>At least 12 characters.</small></label>
            <label>CONFIRM NEW PASSWORD<input type="password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} minLength={12} autoComplete="new-password" required/></label>
            <button className="nx-account-primary" disabled={busy}>{busy ? "Updating…" : "Update password"}<ArrowRight size={16}/></button>
          </form>
        </>}
        {error && <div className="nx-account-message error">{error}</div>}
        {notice && <div className="nx-account-message success"><CheckCircle2 size={16}/>{notice}</div>}
      </section>
    </div>
  </Shell>;
}

export function LogoutPage({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: () => void }) {
  return <main className="nx-account-shell nx-logout-page">
    <section className="nx-logout-card">
      <span className="nx-logout-symbol"><LogOut size={28}/></span>
      <div className="nx-account-heading"><span>SECURE SESSION / EXIT</span><h1>Sign out of PRAVAHA NEXUS?</h1></div>
      <p>Your current browser session will be cleared. You can sign in again whenever you need access to the plant workspace.</p>
      <div className="nx-logout-actions"><button className="nx-account-secondary" onClick={onCancel}>Stay signed in</button><button className="nx-account-primary" onClick={onConfirm}>Sign out securely<ArrowRight size={16}/></button></div>
      <small><ShieldCheck size={14}/> Your account and plant data will remain unchanged.</small>
    </section>
  </main>;
}

export function SignedOutPage({ onSignIn }: { onSignIn: () => void }) {
  return <main className="nx-account-shell nx-logout-page">
    <motion.section className="nx-logout-card" initial={{opacity:0,y:12}} animate={{opacity:1,y:0}}>
      <span className="nx-logout-symbol success"><CheckCircle2 size={30}/></span>
      <div className="nx-account-heading"><span>SESSION CLOSED</span><h1>You’re securely signed out.</h1></div>
      <p>Your PRAVAHA NEXUS session has ended on this device. Your workspace data remains safe.</p>
      <button className="nx-account-primary nx-logout-full" onClick={onSignIn}>Return to sign in<ArrowRight size={16}/></button>
    </motion.section>
  </main>;
}

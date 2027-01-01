
import { useEffect, useState } from "react";
import type {
  FormEvent,
  InputHTMLAttributes,
  ReactNode,
} from "react";
import axios from "axios";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Factory,
  Fingerprint,
  LockKeyhole,
  Mail,
  ShieldCheck,
  Sparkles,
  Waves,
  UserRound,
  CheckCircle2,
  KeyRound,
} from "lucide-react";

import LoadingIndicator from "./LoadingIndicator";

type User = {
  id: string;
  email: string;
  full_name: string;
  role: "Admin" | "Engineer" | "Operator";
};

type Props = {
  light: boolean;
  onTheme: () => void;
  onAuthenticated: (user: User) => void;
};

type Page =
  | "welcome"
  | "login"
  | "signup"
  | "forgot"
  | "reset"
  | "verify";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://127.0.0.1:8001",
});

export default function AuthExperience({
  light,
  onTheme,
  onAuthenticated,
}: Props) {
  const [page, setPage] = useState<Page>("welcome");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [remember, setRemember] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [resetToken, setResetToken] = useState("");

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const verify = query.get("verify_token");
    const reset = query.get("reset_token");

    if (verify) {
      setPage("verify");
      setBusy(true);

      api
        .post("/api/auth/verify-email", { token: verify })
        .then((r) => {
          setNotice(r.data.message);
          setPage("login");
        })
        .catch((e) => {
          setError(
            e?.response?.data?.detail ||
              "This verification link is invalid or expired."
          );
          setPage("login");
        })
        .finally(() => {
          setBusy(false);
          window.history.replaceState(
            {},
            "",
            window.location.pathname
          );
        });
    } else if (reset) {
      setResetToken(reset);
      setPage("reset");
      window.history.replaceState(
        {},
        "",
        window.location.pathname
      );
    }
  }, []);

  const go = (next: Page) => {
    setError("");
    setNotice("");
    setPage(next);
  };

  const submitLogin = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");

    try {
      const r = await api.post("/api/auth/login", {
        email,
        password,
        remember_me: remember,
      });

      const token = r.data.access_token as string;

      localStorage.removeItem("pravaha_access_token");
      sessionStorage.removeItem("pravaha_access_token");

      (remember ? localStorage : sessionStorage).setItem(
        "pravaha_access_token",
        token
      );

      onAuthenticated(r.data.user as User);
    } catch (err: any) {
      setError(
        err?.response?.data?.detail ||
          "Unable to sign in. Check your details and try again."
      );
    } finally {
      setBusy(false);
    }
  };

  const submitSignup = async (e: FormEvent) => {
    e.preventDefault();

    if (password !== confirm) {
      setError("Your passwords do not match.");
      return;
    }

    setBusy(true);
    setError("");

    try {
      const r = await api.post("/api/auth/register", {
        email,
        full_name: name,
        password,
      });

      setNotice(r.data.message);
      setPage("login");
      setPassword("");
      setConfirm("");
    } catch (err: any) {
      setError(
        err?.response?.data?.detail ||
          "We could not create your account. Please try again."
      );
    } finally {
      setBusy(false);
    }
  };

  const submitForgot = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");

    try {
      const r = await api.post("/api/auth/forgot-password", {
        email,
      });
      setNotice(r.data.message);
    } catch (err: any) {
      setError(
        err?.response?.data?.detail ||
          "Unable to send the reset email. Please try again."
      );
    } finally {
      setBusy(false);
    }
  };

  const submitReset = async (e: FormEvent) => {
    e.preventDefault();

    if (password !== confirm) {
      setError("Your passwords do not match.");
      return;
    }

    setBusy(true);
    setError("");

    try {
      const r = await api.post(
        "/api/auth/reset-password",
        { password },
        { params: { token: resetToken } }
      );

      setNotice(r.data.message);
      setPage("login");
      setPassword("");
      setConfirm("");
      setEmail("");
    } catch (err: any) {
      setError(
        err?.response?.data?.detail ||
          "This reset link is invalid or expired."
      );
    } finally {
      setBusy(false);
    }
  };

  const back = () => {
    setError("");
    setNotice("");
    setPassword("");
    setConfirm("");
    setPage("welcome");
  };

  const field = (
    label: string,
    icon: ReactNode,
    props: InputHTMLAttributes<HTMLInputElement>,
    passwordField = false
  ) => (
    <label>
      {label}
      <div className="auth-input-wrap">
        {icon}
        <input {...props} />
        {passwordField && (
          <button
            type="button"
            className="password-toggle"
            onClick={() => setShowPassword(!showPassword)}
            aria-label={
              showPassword ? "Hide password" : "Show password"
            }
          >
            {showPassword ? (
              <EyeOff size={16} />
            ) : (
              <Eye size={16} />
            )}
          </button>
        )}
      </div>
    </label>
  );

  const passwordInput = (
    value: string,
    setter: (v: string) => void,
    placeholder: string,
    autoComplete: string
  ) => (
    <div className="auth-input-wrap">
      <LockKeyhole size={16} />
      <input
        type={showPassword ? "text" : "password"}
        autoComplete={autoComplete}
        placeholder={placeholder}
        value={value}
        onChange={(e) => setter(e.target.value)}
        minLength={12}
        maxLength={256}
        required
      />
      <button
        type="button"
        className="password-toggle"
        onClick={() => setShowPassword(!showPassword)}
        aria-label={
          showPassword ? "Hide password" : "Show password"
        }
      >
        {showPassword ? (
          <EyeOff size={16} />
        ) : (
          <Eye size={16} />
        )}
      </button>
    </div>
  );

  const panelTitle: Record<
    Exclude<Page, "welcome">,
    { eyebrow: string; title: string; desc: string }
  > = {
    login: {
      eyebrow: "SECURE WORKSPACE ACCESS",
      title: "Welcome back.",
      desc: "Sign in to your industrial intelligence workspace.",
    },
    signup: {
      eyebrow: "CREATE YOUR WORKSPACE ID",
      title: "Join the signal.",
      desc: "Create your account with your name, email and password.",
    },
    forgot: {
      eyebrow: "ACCOUNT RECOVERY",
      title: "Reset your access.",
      desc: "We'll send a secure, time-limited recovery link to your inbox.",
    },
    reset: {
      eyebrow: "SECURE CREDENTIAL UPDATE",
      title: "Choose a new password.",
      desc: "Use at least 12 characters. Your other sessions will be signed out.",
    },
    verify: {
      eyebrow: "EMAIL VERIFICATION",
      title: "Confirm your inbox.",
      desc: "We're checking your secure verification link.",
    },
  };

  return (
    <div
      className={`${light ? "auth-root light" : "auth-root"} ${
        page === "welcome"
          ? "auth-welcome-theme"
          : "auth-login-theme"
      }`}
    >
      <AnimatePresence>
        {busy && (
          <motion.div
            role="status"
            aria-live="polite"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 100000,
              display: "grid",
              placeItems: "center",
              background: "rgba(5, 13, 23, .48)",
              backdropFilter: "blur(20px) saturate(150%)",
              WebkitBackdropFilter: "blur(20px) saturate(150%)"
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: .82, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: .92 }}
              transition={{ type: "spring", stiffness: 180, damping: 20 }}
              style={{
                width: "min(370px, calc(100vw - 36px))",
                padding: "40px 30px",
                borderRadius: 28,
                textAlign: "center",
                color: "#f4fbf8",
                background: "linear-gradient(145deg, rgba(255,255,255,.16), rgba(255,255,255,.055))",
                border: "1px solid rgba(255,255,255,.24)",
                boxShadow: "0 25px 90px rgba(0,0,0,.4)"
              }}
            >
              <div style={{
                position: "relative",
                width: 120,
                height: 120,
                margin: "0 auto 25px",
                display: "grid",
                placeItems: "center"
              }}>
                <motion.div
                  animate={{ rotate: 360 }}
                  transition={{ duration: 2.8, repeat: Infinity, ease: "linear" }}
                  style={{
                    position: "absolute",
                    inset: 1,
                    borderRadius: "50%",
                    border: "2px solid transparent",
                    borderTopColor: "#65e9c2",
                    borderRightColor: "rgba(101,233,194,.35)"
                  }}
                />
                <motion.div
                  animate={{ rotate: -360 }}
                  transition={{ duration: 4.5, repeat: Infinity, ease: "linear" }}
                  style={{
                    position: "absolute",
                    inset: 13,
                    borderRadius: "50%",
                    border: "2px dashed rgba(255,255,255,.5)"
                  }}
                />
                <motion.div
                  animate={{ scale: [1, 1.14, 1], opacity: [.8, 1, .8] }}
                  transition={{ duration: 1.6, repeat: Infinity }}
                  style={{
                    width: 65,
                    height: 65,
                    display: "grid",
                    placeItems: "center",
                    borderRadius: "50%",
                    color: "#082d27",
                    background: "linear-gradient(145deg, #a1f5dc, #36cba4)",
                    boxShadow: "0 0 38px rgba(54,203,164,.6)"
                  }}
                >
                  <Activity size={32} strokeWidth={2.3} />
                </motion.div>
              </div>

              <div style={{
                fontSize: 10,
                fontWeight: 800,
                letterSpacing: "2.5px",
                color: "#8cebd0",
                marginBottom: 11
              }}>
                PRAVAHA NEXUS
              </div>

              <h2 style={{ margin: "0 0 10px", fontSize: 21 }}>
                {page === "login" ? "Securing your workspace" :
                 page === "signup" ? "Creating your account" :
                 page === "forgot" ? "Preparing account recovery" :
                 page === "reset" ? "Updating your credentials" :
                 "Verifying your identity"}
              </h2>

              <p style={{
                margin: 0,
                fontSize: 13,
                lineHeight: 1.65,
                color: "rgba(240,250,246,.74)"
              }}>
                Please wait while PRAVAHA securely processes your request.
              </p>

              <div style={{
                height: 3,
                overflow: "hidden",
                borderRadius: 10,
                background: "rgba(255,255,255,.13)",
                marginTop: 25
              }}>
                <motion.div
                  animate={{ x: ["-100%", "250%"] }}
                  transition={{ duration: 1.5, repeat: Infinity, ease: "easeInOut" }}
                  style={{
                    width: "40%",
                    height: "100%",
                    borderRadius: 10,
                    background: "linear-gradient(90deg, #39cda5, #b2ffe9)"
                  }}
                />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="auth-noise" />
      <div className="auth-glow auth-glow-a" />
      <div className="auth-glow auth-glow-b" />

      <header className="auth-topbar">
        <div className="auth-brand">
          <span className="auth-brand-mark">
            <Activity size={21} />
          </span>
          <span>
            <b>
              PRAVAHA <i>NEXUS</i>
            </b>
            <small>INDUSTRIAL RESOURCE INTELLIGENCE</small>
          </span>
        </div>

        <div className="auth-top-actions">
          <span className="auth-status">
            <span className="live-dot" /> SYSTEM OPERATIONAL
          </span>
          <button
            className="glass-icon"
            onClick={onTheme}
            aria-label="Toggle theme"
          >
            {light ? "â—" : "â˜¼"}
          </button>
        </div>
      </header>

      <AnimatePresence mode="wait">
        {page === "welcome" ? (
          <motion.main
            key="welcome"
            className="auth-welcome"
            initial={{ opacity: 0, filter: "blur(12px)" }}
            animate={{ opacity: 1, filter: "blur(0px)" }}
            exit={{
              opacity: 0,
              scale: 0.96,
              filter: "blur(10px)",
            }}
            transition={{ duration: 0.55 }}
          >
            <section className="welcome-copy">
              <motion.div
                className="eyebrow mint"
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.2 }}
              >
                <Sparkles size={14} /> THE INTELLIGENCE LAYER FOR INDUSTRY
              </motion.div>

              <motion.h1
                initial={{ opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.28, duration: 0.85 }}
              >
                See the invisible.
                <br />
                <span>Change the outcome.</span>
              </motion.h1>

              <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.55 }}
              >
                One connected intelligence layer for electricity,
                water, fuel and process performance. Detect abnormal
                patterns, investigate the evidence and verify every
                improvement.
              </motion.p>

              <motion.div
                className="welcome-cta-row"
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.7 }}
              >
                <button
                  className="primary cta"
                  onClick={() => go("login")}
                >
                  Enter the command centre <ArrowRight size={17} />
                </button>

                <button
                  className="auth-text-link"
                  onClick={() => go("signup")}
                >
                  Create an account
                </button>

                <span>
                  <ShieldCheck size={15} /> Secure, role-based workspace
                </span>
              </motion.div>

              <div className="welcome-stats">
                <div>
                  <b>03</b>
                  <small>RESOURCE STREAMS</small>
                </div>
                <div>
                  <b>08</b>
                  <small>PROCESS ASSETS</small>
                </div>
                <div>
                  <b>05</b>
                  <small>INTELLIGENCE STAGES</small>
                </div>
              </div>
            </section>

            <section
              className="welcome-visual"
              aria-label="Animated industrial intelligence portal"
            >
              <div className="portal-aura" />
              <div className="portal-orbit orbit-a" />
              <div className="portal-orbit orbit-b" />
              <div className="portal-orbit orbit-c" />

              <div className="portal-glass">
                <div className="portal-glass-inner">
                  <Factory size={55} />
                  <b>NX / CORE</b>
                  <small>RESOURCE INTELLIGENCE</small>
                </div>
              </div>

              <div className="portal-data data-a">
                <span className="live-dot" /> RESOURCE PULSE
                <b>LIVE SIGNALS</b>
              </div>

              <div className="portal-data data-b">
                <Waves size={14} /> PROCESS FLOW
                <b>03 STREAMS</b>
              </div>

              <span className="portal-particle pp-a" />
              <span className="portal-particle pp-b" />
              <span className="portal-particle pp-c" />
              <span className="portal-particle pp-d" />

              <div className="portal-caption">
                COLLECT <i /> DETECT <i /> INVESTIGATE <i /> VERIFY
              </div>
            </section>

            <motion.div
              className="welcome-bottomline"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 1 }}
            >
              PS10 Â· Q010
              <span>
                SEE THE WASTE. FIND THE CAUSE. PROVE THE IMPROVEMENT.
              </span>
            </motion.div>
          </motion.main>
        ) : (
          <motion.main
            key={page}
            className="auth-login auth-form-page"
            initial={{ opacity: 0, x: 35, filter: "blur(8px)" }}
            animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, x: -25, filter: "blur(8px)" }}
            transition={{
              duration: 0.45,
              ease: [0.2, 0.8, 0.2, 1],
            }}
          >
            <section className="login-story">
              <button className="back-link" onClick={back}>
                <ArrowLeft size={15} /> Back to welcome
              </button>

              <div className="login-story-core">
                <div className="login-emblem">
                  <Fingerprint size={38} />
                </div>

                <div className="eyebrow mint">
                  IDENTITY Â· TRUST Â· RESOURCE INTELLIGENCE
                </div>

                <h1>
                  {page === "signup"
                    ? "A smarter way to work together."
                    : page === "forgot" || page === "reset"
                      ? "Access restored. Confidence renewed."
                      : "Your workspace. Your intelligence."}
                </h1>

                <p>
                  PRAVAHA NEXUS brings industrial resource signals,
                  evidence-led investigation and accountable improvement
                  into one secure command centre.
                </p>

                <div className="login-assurance">
                  <div>
                    <ShieldCheck size={17} />
                    <span>
                      <b>Protected access</b>
                      <small>Verified email and signed sessions</small>
                    </span>
                  </div>

                  <div>
                    <LockKeyhole size={17} />
                    <span>
                      <b>Least-privilege roles</b>
                      <small>Workspace permissions assigned securely</small>
                    </span>
                  </div>

                  <div>
                    <Activity size={17} />
                    <span>
                      <b>Human-led decisions</b>
                      <small>
                        Engineers stay in control of interventions
                      </small>
                    </span>
                  </div>
                </div>
              </div>

              <div className="login-story-footer">
                PRAVAHA NEXUS / INDUSTRIAL RESOURCE INTELLIGENCE
              </div>
            </section>

            <section className="login-panel-wrap">
              <motion.div
                className="login-panel"
                initial={{ opacity: 0, y: 20, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ delay: 0.12, duration: 0.5 }}
              >
                <div className="login-panel-head">
                  <div className="login-lock">
                    {page === "signup" ? (
                      <UserRound size={20} />
                    ) : page === "forgot" || page === "reset" ? (
                      <KeyRound size={20} />
                    ) : (
                      <LockKeyhole size={20} />
                    )}
                  </div>

                  <div className="eyebrow mint">
                    {panelTitle[page].eyebrow}
                  </div>

                  <h2>{panelTitle[page].title}</h2>
                  <p>{panelTitle[page].desc}</p>
                </div>

                {page === "verify" && (
                  <div className="login-help">
                    <LoadingIndicator
                      size="md"
                      label="Validating your verification link"
                    />
                  </div>
                )}

                {page === "login" && (
                  <form onSubmit={submitLogin} className="login-form">
                    {field("WORK EMAIL", <Mail size={16} />, {
                      type: "email",
                      autoComplete: "username",
                      placeholder: "name@company.com",
                      value: email,
                      onChange: (e) => setEmail(e.target.value),
                      required: true,
                    })}

                    <label>
                      PASSWORD
                      {passwordInput(
                        password,
                        setPassword,
                        "Enter your password",
                        "current-password"
                      )}
                    </label>

                    <div className="login-options">
                      <label className="remember-option">
                        <input
                          type="checkbox"
                          checked={remember}
                          onChange={(e) =>
                            setRemember(e.target.checked)
                          }
                        />
                        Keep me signed in
                      </label>

                      <button
                        type="button"
                        className="auth-text-link"
                        onClick={() => go("forgot")}
                      >
                        Forgot password?
                      </button>
                    </div>

                    {error && (
                      <motion.div className="auth-error">
                        {error}
                      </motion.div>
                    )}

                    <button
                      className="primary login-submit"
                      type="submit"
                      disabled={busy}
                    >
                      {busy ? (
                        <LoadingIndicator
                          size="sm"
                          label="Authenticating"
                        />
                      ) : (
                        <>
                          Sign in to workspace <ArrowRight size={16} />
                        </>
                      )}
                    </button>

                    <div className="auth-switch">
                      New to PRAVAHA?{" "}
                      <button
                        type="button"
                        onClick={() => go("signup")}
                      >
                        Create your account <ArrowRight size={14} />
                      </button>
                    </div>
                  </form>
                )}

                {page === "signup" && (
                  <form onSubmit={submitSignup} className="login-form">
                    {field("FULL NAME", <UserRound size={16} />, {
                      type: "text",
                      autoComplete: "name",
                      placeholder: "Your full name",
                      value: name,
                      onChange: (e) => setName(e.target.value),
                      minLength: 2,
                      maxLength: 100,
                      required: true,
                    })}

                    {field("WORK EMAIL", <Mail size={16} />, {
                      type: "email",
                      autoComplete: "email",
                      placeholder: "you@company.com",
                      value: email,
                      onChange: (e) => setEmail(e.target.value),
                      required: true,
                    })}

                    <label>
                      PASSWORD
                      {passwordInput(
                        password,
                        setPassword,
                        "At least 12 characters",
                        "new-password"
                      )}
                    </label>

                    <label>
                      CONFIRM PASSWORD
                      {passwordInput(
                        confirm,
                        setConfirm,
                        "Enter your password again",
                        "new-password"
                      )}
                    </label>

                    <div className="login-help">
                      <ShieldCheck size={15} />
                      <span>
                        Your account is ready to use after registration.
                        An administrator can grant additional access
                        when needed.
                      </span>
                    </div>

                    {error && (
                      <div className="auth-error">{error}</div>
                    )}

                    <button
                      className="primary login-submit"
                      type="submit"
                      disabled={busy}
                    >
                      {busy ? (
                        <LoadingIndicator
                          size="sm"
                          label="Creating account"
                        />
                      ) : (
                        <>
                          Create account <ArrowRight size={16} />
                        </>
                      )}
                    </button>

                    <div className="auth-switch">
                      Already registered?{" "}
                      <button
                        type="button"
                        onClick={() => go("login")}
                      >
                        Sign in
                      </button>
                    </div>
                  </form>
                )}

                {page === "forgot" && (
                  <form onSubmit={submitForgot} className="login-form">
                    {field("ACCOUNT EMAIL", <Mail size={16} />, {
                      type: "email",
                      autoComplete: "email",
                      placeholder: "you@company.com",
                      value: email,
                      onChange: (e) => setEmail(e.target.value),
                      required: true,
                    })}

                    {error && (
                      <div className="auth-error">{error}</div>
                    )}

                    {notice && (
                      <div className="auth-success">
                        <CheckCircle2 size={16} />
                        {notice}
                      </div>
                    )}

                    <button
                      className="primary login-submit"
                      type="submit"
                      disabled={busy}
                    >
                      {busy ? (
                        <LoadingIndicator
                          size="sm"
                          label="Sending secure link"
                        />
                      ) : (
                        <>
                          Send recovery link <ArrowRight size={16} />
                        </>
                      )}
                    </button>

                    <div className="auth-switch">
                      <button
                        type="button"
                        onClick={() => go("login")}
                      >
                        Return to sign in
                      </button>
                    </div>
                  </form>
                )}

                {page === "reset" && (
                  <form onSubmit={submitReset} className="login-form">
                    <label>
                      NEW PASSWORD
                      {passwordInput(
                        password,
                        setPassword,
                        "At least 12 characters",
                        "new-password"
                      )}
                    </label>

                    <label>
                      CONFIRM NEW PASSWORD
                      {passwordInput(
                        confirm,
                        setConfirm,
                        "Enter your new password again",
                        "new-password"
                      )}
                    </label>

                    {error && (
                      <div className="auth-error">{error}</div>
                    )}

                    <button
                      className="primary login-submit"
                      type="submit"
                      disabled={busy}
                    >
                      {busy ? (
                        <LoadingIndicator
                          size="sm"
                          label="Updating password"
                        />
                      ) : (
                        <>
                          Update password <ArrowRight size={16} />
                        </>
                      )}
                    </button>

                    <div className="auth-switch">
                      <button
                        type="button"
                        onClick={() => go("login")}
                      >
                        Return to sign in
                      </button>
                    </div>
                  </form>
                )}

                {notice && page === "login" && (
                  <div className="auth-success">
                    <CheckCircle2 size={16} />
                    {notice}
                  </div>
                )}

                <div className="login-panel-foot">
                  SECURE IDENTITY Â· EMAIL VERIFICATION Â· SESSION PROTECTION
                </div>
              </motion.div>
            </section>
          </motion.main>
        )}
      </AnimatePresence>
    </div>
  );
}

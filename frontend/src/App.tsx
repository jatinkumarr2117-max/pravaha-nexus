import { useEffect, useMemo, useState } from "react";
import AuthExperience from "./AuthExperience";
import AccountCenter, { LogoutPage, SignedOutPage } from "./AccountCenter";
import FactoryDigitalTwin from "./FactoryDigitalTwin";
import LoadingIndicator from "./LoadingIndicator";
import { AnimatePresence, motion } from "framer-motion";
import axios from "axios";
import {
  Activity, AlertTriangle, ArrowDownRight, ArrowRight, ArrowUpRight, BarChart3,
  BrainCircuit, Check, CheckCircle2, ChevronDown, CircleHelp, Clock3, Command,
  Factory, FileUp, Flame, Gauge, Leaf, Menu, RefreshCw, Search, Settings2, Database,
  ShieldCheck, Sparkles, TrendingDown, Waves, X, Zap, LogOut, Sun, Moon
} from "lucide-react";
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
  BarChart, Bar
} from "recharts";
import "./nexus-refresh.css";
import "./theme.css";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://127.0.0.1:8001"
});

api.interceptors.request.use(config => {
  const token =
    localStorage.getItem("pravaha_access_token") ||
    sessionStorage.getItem("pravaha_access_token");

  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

type AlertItem = {
  id: string;
  severity: string;
  category: string;
  machine: string;
  message: string;
  evidence: string;
  recommendation: string;
  potential_saving_kwh: number;
};

type Data = {
  kpis: {
    electricity_kwh: number;
    water_liters: number;
    fuel_kg: number;
    production_units: number;
    sec_kwh_per_unit: number | null;
    estimated_electricity_cost_inr: number;
  };
  machine_summary: any[];
  alerts: AlertItem[];
  hourly: any[];
  source: string;
  rows: number;
};

type Tab =
  | "Overview"
  | "Factory Digital Twin"
  | "Resources"
  | "Signals"
  | "AI Detective"
  | "Recommendations"
  | "Verification"
  | "What-if Lab"
  | "Data";

const nav: { label: Tab; icon: any; hint: string }[] = [
  { label: "Overview", icon: Gauge, hint: "Your plant at a glance" },
  { label: "Factory Digital Twin", icon: Factory, hint: "Explore the interactive plant model" },
  { label: "Resources", icon: Waves, hint: "Consumption and assets" },
  { label: "Signals", icon: Activity, hint: "Anomalies and evidence" },
  { label: "AI Detective", icon: BrainCircuit, hint: "Investigate root causes" },
  { label: "Recommendations", icon: Leaf, hint: "Prioritised actions" },
  { label: "Verification", icon: ShieldCheck, hint: "Measure improvements" },
  { label: "What-if Lab", icon: Settings2, hint: "Explore scenarios" },
  { label: "Data", icon: Database, hint: "Import and manage factory readings" },
];

const money = (n: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0
  }).format(n || 0);

const number = (n: number) =>
  Number(n || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 0
  });

function Dashboard({ onLogout }: { onLogout: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [tab, setTab] = useState<Tab>(() => {
    const slug = window.location.pathname.slice(1);
    return nav.find(item => item.label.toLowerCase().replace(/ /g, "-") === slug)?.label || "Overview";
  });
  const [mobileMenu, setMobileMenu] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    const saved = localStorage.getItem("pravaha_theme");
    return saved === "light" ? "light" : "dark";
  });

  useEffect(() => {
    localStorage.setItem("pravaha_theme", theme);
    document.documentElement.dataset.pravahaTheme = theme;
  }, [theme]);
  useEffect(() => {
    const syncTab = () => {
      const slug = window.location.pathname.slice(1);
      const next = nav.find(item => item.label.toLowerCase().replace(/ /g, "-") === slug)?.label;
      if (next) setTab(next);
    };
    window.addEventListener("popstate", syncTab);
    return () => window.removeEventListener("popstate", syncTab);
  }, []);


  const [scenario, setScenario] = useState({
    electricity: 10,
    water: 8,
    fuel: 5
  });

  const [simulation, setSimulation] = useState<any>(null);
  const [selectedMachine, setSelectedMachine] = useState("Compressor 01");
  const [investigation, setInvestigation] = useState<any>(null);
  const [investigating, setInvestigating] = useState(false);
  const [detectiveProof, setDetectiveProof] = useState<any>(null);
  const [proofBusy, setProofBusy] = useState(false);
  const [recommendationItems, setRecommendationItems] = useState<any[]>([]);
  const [baseline, setBaseline] = useState<any>(null);
  const [verification, setVerification] = useState<any>(null);
  const [verifying, setVerifying] = useState(false);
  const [query, setQuery] = useState("");
  const [simulating, setSimulating] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [loadingRecommendations, setLoadingRecommendations] = useState(false);

  const refresh = async () => {
    setBusy(true);
    setError("");

    try {
      const r = await api.get("/api/analytics/overview");
      setData(r.data);
    } catch {
      setError(
        "The analytics service is not responding. Check that the backend is running, then retry."
      );
    } finally {
      setBusy(false);
    }
  };

  const loadDemo = async () => {
    setBusy(true);
    setError("");

    try {
      const r = await api.post("/api/demo/load");
      setNotice(r.data.message || "Demo dataset loaded.");
      await refresh();
    } catch {
      setError("Could not load the demo dataset. Check the backend connection.");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const loadRecommendations = async () => {
    setLoadingRecommendations(true);
    setError("");

    try {
      const r = await api.get("/api/recommendations");
      setRecommendationItems(r.data.items || []);
    } catch {
      setError("Could not load recommendations.");
    } finally {
      setLoadingRecommendations(false);
    }
  };

  const saveBaseline = async () => {
    setVerifying(true);
    setError("");

    try {
      const r = await api.post(
        "/api/verification/baselines",
        null,
        { params: { label: "Dashboard baseline" } }
      );

      setBaseline(r.data);
      setVerification(null);
      setNotice("Baseline captured for this backend session.");
    } catch {
      setError("Could not capture a baseline.");
    } finally {
      setVerifying(false);
    }
  };

  const compareBaseline = async () => {
    if (!baseline) return;

    setVerifying(true);
    setError("");

    try {
      const r = await api.post(
        "/api/verification/compare/" + baseline.id
      );

      setVerification(r.data);
    } catch {
      setError("Could not compare the active dataset with this baseline.");
    } finally {
      setVerifying(false);
    }
  };

  const loadDetectiveProof = async () => {
    setProofBusy(true);
    setError("");
    try {
      const r = await api.get("/api/demo/detective-proof");
      setDetectiveProof(r.data);
    } catch {
      setError("Could not load the synthetic fault-detection proof.");
    } finally {
      setProofBusy(false);
    }
  };

  const runInvestigation = async () => {
    setInvestigating(true);
    setError("");

    try {
      const r = await api.get(
        "/api/intelligence/investigate",
        { params: { machine: selectedMachine } }
      );

      setInvestigation(r.data);
    } catch {
      setError(
        "Investigation could not be completed. Check the active dataset and backend."
      );
    } finally {
      setInvestigating(false);
    }
  };

  const runSimulation = async () => {
    setSimulating(true);
    setError("");

    try {
      const r = await api.post(
        "/api/simulate",
        null,
        {
          params: {
            electricity_reduction_percent: scenario.electricity,
            water_reduction_percent: scenario.water,
            fuel_reduction_percent: scenario.fuel
          }
        }
      );

      setSimulation(r.data);
      setNotice("Scenario calculation completed.");
    } catch {
      setError("The scenario could not be calculated.");
    } finally {
      setSimulating(false);
    }
  };

  const upload = async (file?: File) => {
    if (!file) return;

    setUploading(true);
    setError("");

    const form = new FormData();
    form.append("file", file);

    try {
      const queued = await api.post("/api/data/upload", form);
      const jobId = queued.data.job_id as string;
      if (!jobId) throw new Error("The upload job was not queued.");
      let completed = false;
      for (let attempt = 0; attempt < 400; attempt += 1) {
        await new Promise(resolve => window.setTimeout(resolve, 1500));
        const job = await api.get("/api/jobs/" + encodeURIComponent(jobId));
        if (job.data.status === "completed") {
          completed = true;
          setNotice("Imported " + job.data.rows + " readings. Dashboard analytics are refreshed.");
          await refresh();
          break;
        }
        if (job.data.status === "failed") throw new Error(job.data.error || "The background import failed.");
      }
      if (!completed) throw new Error("Import is taking longer than expected. Refresh and check the job status.");
    } catch (e: any) {
      setError(
        e?.message || e?.response?.data?.detail?.errors?.join(" ") ||
        "Upload failed. Check the required columns and file format."
      );
    } finally {
      setUploading(false);
    }
  };

  const k = data?.kpis;

  const filteredMachines = useMemo(
    () =>
      (data?.machine_summary || []).filter((m: any) =>
        `${m.machine} ${m.department}`
          .toLowerCase()
          .includes(query.toLowerCase())
      ),
    [data, query]
  );

  const current = nav.find(n => n.label === tab)!;

  const loadingLabel =
    uploading ? "Importing factory data" :
    simulating ? "Generating your scenario" :
    investigating ? "Investigating machine signals" :
    verifying ? "Verifying resource performance" :
    loadingRecommendations ? "Preparing recommendations" :
    busy ? "Connecting to plant intelligence" :
    "";

  const loadingDetail =
    uploading ? "Validating and processing your uploaded readings" :
    simulating ? "Calculating projected electricity, water and fuel savings" :
    investigating ? "Examining machine readings and possible root causes" :
    verifying ? "Comparing the active dataset against your baseline" :
    loadingRecommendations ? "Finding evidence-linked efficiency opportunities" :
    busy ? "Retrieving your plant analytics and resource signals" :
    "";

  return (
    <div className="nx-shell" data-theme={theme}>
      <AnimatePresence>
        {!!loadingLabel && (
          <motion.div
            className="nx-global-loading"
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
              background: "rgba(5, 15, 24, 0.42)",
              backdropFilter: "blur(18px) saturate(150%)",
              WebkitBackdropFilter: "blur(18px) saturate(150%)"
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.82, y: 18 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 12 }}
              transition={{ type: "spring", stiffness: 180, damping: 20 }}
              style={{
                width: "min(360px, calc(100vw - 40px))",
                padding: "38px 28px",
                borderRadius: 28,
                textAlign: "center",
                color: "#f4fbf8",
                background: "linear-gradient(145deg, rgba(255,255,255,.15), rgba(255,255,255,.055))",
                border: "1px solid rgba(255,255,255,.23)",
                boxShadow: "0 25px 90px rgba(0,0,0,.35), inset 0 1px 0 rgba(255,255,255,.2)"
              }}
            >
              <div style={{
                position: "relative",
                width: 116,
                height: 116,
                margin: "0 auto 25px",
                display: "grid",
                placeItems: "center"
              }}>
                <motion.div
                  animate={{ rotate: 360 }}
                  transition={{ duration: 3, repeat: Infinity, ease: "linear" }}
                  style={{
                    position: "absolute",
                    inset: 2,
                    borderRadius: "50%",
                    border: "2px solid transparent",
                    borderTopColor: "#63e6c1",
                    borderRightColor: "rgba(99,230,193,.35)"
                  }}
                />
                <motion.div
                  animate={{ rotate: -360 }}
                  transition={{ duration: 5, repeat: Infinity, ease: "linear" }}
                  style={{
                    position: "absolute",
                    inset: 13,
                    borderRadius: "50%",
                    border: "2px dashed rgba(255,255,255,.48)"
                  }}
                />
                <motion.div
                  animate={{ scale: [1, 1.13, 1], opacity: [.75, 1, .75] }}
                  transition={{ duration: 1.7, repeat: Infinity, ease: "easeInOut" }}
                  style={{
                    width: 62,
                    height: 62,
                    display: "grid",
                    placeItems: "center",
                    borderRadius: "50%",
                    color: "#082d27",
                    background: "linear-gradient(145deg, #a1f5dc, #36cba4)",
                    boxShadow: "0 0 35px rgba(54,203,164,.55)"
                  }}
                >
                  <Activity size={30} strokeWidth={2.3} />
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

              <motion.h2
                key={loadingLabel}
                initial={{ opacity: 0, y: 7 }}
                animate={{ opacity: 1, y: 0 }}
                style={{
                  margin: "0 0 10px",
                  fontSize: 21,
                  fontWeight: 700,
                  letterSpacing: "-.5px"
                }}
              >
                {loadingLabel}
              </motion.h2>

              <p style={{
                margin: 0,
                fontSize: 13,
                lineHeight: 1.65,
                color: "rgba(240,250,246,.72)"
              }}>
                {loadingDetail}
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
      <AnimatePresence>
        {mobileMenu && (
          <motion.button
            className="nx-scrim"
            aria-label="Close navigation"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setMobileMenu(false)}
          />
        )}
      </AnimatePresence>

      <aside className={`nx-sidebar ${mobileMenu ? "is-open" : ""}`}>
        <div className="nx-brand">
          <span className="nx-brand-symbol">
            <Activity size={21} strokeWidth={2.4} />
          </span>

          <span>
            <b>PRAVAHA<span> / NEXUS</span></b>
            <small>INDUSTRIAL INTELLIGENCE</small>
          </span>

          <button
            className="nx-mobile-close"
            onClick={() => setMobileMenu(false)}
            aria-label="Close menu"
          >
            <X size={18} />
          </button>
        </div>

        <div className="nx-workspace">
          <span className="nx-workspace-icon">
            <Factory size={16} />
          </span>

          <span>
            <b>Plant workspace</b>
            <small>PS10 Â· Q010</small>
          </span>

          <ChevronDown size={15} />
        </div>

        <div className="nx-nav-label">COMMAND CENTRE</div>

        <nav className="nx-nav">
          {nav.map(item => {
            const Icon = item.icon;

            return (
              <button
                key={item.label}
                className={`nx-nav-item ${
                  tab === item.label ? "active" : ""
                }`}
                onClick={() => {
                  setTab(item.label);
                  setMobileMenu(false);
                  const route = item.label.toLowerCase().replace(/ /g, "-");
                  window.history.pushState({}, "", "/" + route);
                }}
              >
                <Icon size={18} />
                <span>{item.label}</span>
                {tab === item.label && (
                  <span className="nx-nav-active-dot" />
                )}
              </button>
            );
          })}
        </nav>

        <div className="nx-sidebar-bottom">
          <div className="nx-support-card">
            <span className="nx-support-icon">
              <CircleHelp size={17} />
            </span>

            <b>Need a hand?</b>
            <p>
              Explore the intelligence workspace and its evidence.
            </p>

            <span className="nx-support-link">
              Workspace guide <ArrowUpRight size={13} />
            </span>
          </div>

          <div className="nx-connection">
            <span className="nx-pulse-dot" />

            <span>
              <b>System connected</b>
              <small>{data?.source || "Waiting for data source"}</small>
            </span>

            <span className="nx-connection-menu">â€¢â€¢â€¢</span>
          </div>
        </div>
      </aside>

      <main className="nx-main">
        <header className="nx-topbar">
          <div className="nx-top-left">
            <button
              className="nx-menu-toggle"
              onClick={() => setMobileMenu(true)}
              aria-label="Open navigation"
            >
              <Menu size={20} />
            </button>

            <div className="nx-breadcrumb">
              Workspace <span>/</span> <b>{tab}</b>
            </div>
          </div>

          <div className="nx-top-actions">
            <button
              className="nx-theme-toggle"
              type="button"
              onClick={() => setTheme(current => current === "dark" ? "light" : "dark")}
              aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
              title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            >
              {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
              <span>{theme === "dark" ? "Light mode" : "Dark mode"}</span>
            </button>

            <div className="nx-live-status">
              <span className="nx-pulse-dot" />
              LIVE MONITORING
            </div>

            <button
              className={`nx-icon-button ${busy ? "spinning" : ""}`}
              onClick={() => void refresh()}
              title="Refresh data"
            >
              <RefreshCw size={17} />
            </button>

            <label className="nx-import-button">
              <FileUp size={16} />
              <span>Import data</span>

              <input
                type="file"
                accept=".csv,.xlsx"
                hidden
                onChange={e => {
                  void upload(e.target.files?.[0]);
                  e.currentTarget.value = "";
                }}
              />
            </label>

            <button
              className="nx-avatar nx-account-trigger"
              title="Account settings"
              aria-label="Open account settings"
              onClick={() => { window.history.pushState({}, "", "/account"); window.dispatchEvent(new PopStateEvent("popstate")); }}
            >
              PN
            </button>

            <button
              className="nx-icon-button nx-logout-button"
              onClick={() => { window.history.pushState({}, "", "/logout"); window.dispatchEvent(new PopStateEvent("popstate")); }}
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut size={17} />
            </button>
          </div>
        </header>

        <div className="nx-content">
          <AnimatePresence mode="wait">
            <motion.div
              key={tab}
              className="nx-page"
              initial={{
                opacity: 0,
                y: 12,
                filter: "blur(4px)"
              }}
              animate={{
                opacity: 1,
                y: 0,
                filter: "blur(0px)"
              }}
              exit={{
                opacity: 0,
                y: -8,
                filter: "blur(3px)"
              }}
              transition={{
                duration: 0.28,
                ease: [0.22, 1, 0.36, 1]
              }}
            >
              <div className="nx-page-heading">
                <div>
                  <div className="nx-kicker">
                    <span className="nx-kicker-line" />
                    {current.hint}
                  </div>

                  <h1>
                    {tab === "Overview" ? (
                      <>
                        Good to see you.{" "}
                        <span>Hereâ€™s your plant pulse.</span>
                      </>
                    ) : (
                      tab
                    )}
                  </h1>

                  <p>
                    {tab === "Overview"
                      ? "A clear view of resource performance, emerging signals and opportunities."
                      : current.hint + " across your industrial operations."}
                  </p>
                </div>

                <div className="nx-heading-meta">
                  <span className="nx-date-chip">
                    <Clock3 size={14} />
                    Operational view
                  </span>

                  <span className="nx-data-chip">
                    <span className="nx-pulse-dot" />
                    {data?.source || "Connecting"}
                  </span>
                </div>
              </div>

              {error && (
                <div className="nx-notice nx-error">
                  <AlertTriangle size={17} />
                  <span>{error}</span>
                  <button onClick={() => setError("")}>Dismiss</button>
                </div>
              )}

              {notice && (
                <div className="nx-notice nx-success">
                  <CheckCircle2 size={17} />
                  <span>{notice}</span>
                  <button onClick={() => setNotice("")}>Dismiss</button>
                </div>
              )}

              {!data && busy ? (
                <div className="nx-loading-dashboard">
                  <LoadingIndicator
                    size="large"
                    label="Connecting to plant intelligence"
                    detail="Retrieving analytics and resource signals"
                  />
                </div>
              ) : !data ? (
                <section className="nx-connect-card">
                  <div className="nx-connect-visual">
                    <div className="nx-connect-ring ring-one" />
                    <div className="nx-connect-ring ring-two" />
                    <span>
                      <Factory size={42} />
                    </span>
                  </div>

                  <div className="nx-kicker">
                    YOUR INTELLIGENCE WORKSPACE
                  </div>

                  <h2>Bring your plant data into focus.</h2>

                  <p>
                    Load the labelled synthetic factory dataset to explore
                    resource flows, anomaly detection and evidence-led
                    recommendations.
                  </p>

                  <button
                    className="nx-primary"
                    onClick={() => void loadDemo()}
                    disabled={busy}
                  >
                    {busy ? "Connectingâ€¦" : "Load 30-day demo data"}
                    <ArrowRight size={16} />
                  </button>

                  <small>Demo data only Â· No equipment control</small>
                </section>
              ) : (
                <>
                  {tab === "Overview" && (
                    <>
                      <section className="nx-hero-card">
                        <div className="nx-hero-copy">
                          <div className="nx-hero-overline">
                            <span className="nx-hero-spark">
                              <Sparkles size={13} />
                            </span>

                            THE PLANT, IN PERSPECTIVE
                            <span className="nx-hero-divider" />
                            INTELLIGENCE BRIEF
                          </div>

                          <h2>
                            See the waste.
                            <br />
                            <em>Find the opportunity.</em>
                          </h2>

                          <p>
                            One connected view of electricity, water, fuel
                            and process efficiency â€” built to turn operational
                            signals into informed action.
                          </p>

                          <div className="nx-hero-actions">
                            <button
                              className="nx-hero-button"
                              onClick={() => setTab("Signals")}
                            >
                              Explore live signals
                              <ArrowRight size={15} />
                            </button>

                            <span>
                              <ShieldCheck size={15} />
                              Evidence-led Â· Engineer controlled
                            </span>
                          </div>
                        </div>

                        <div
                          className="nx-hero-graphic"
                          aria-hidden="true"
                        >
                          <div className="nx-orbit orbit-a" />
                          <div className="nx-orbit orbit-b" />
                          <div className="nx-orbit orbit-c" />

                          <div className="nx-core">
                            <Waves size={34} />
                            <span>NX</span>
                          </div>

                          <div className="nx-orbit-label label-a">
                            <Zap size={13} /> ENERGY
                          </div>

                          <div className="nx-orbit-label label-b">
                            <Waves size={13} /> WATER
                          </div>

                          <div className="nx-orbit-label label-c">
                            <Flame size={13} /> FUEL
                          </div>

                          <div className="nx-graphic-glow" />
                        </div>

                        <div className="nx-hero-footer">
                          <span>
                            RESOURCE INTELLIGENCE <b>01 / 04</b>
                          </span>

                          <span>
                            COLLECT <i /> DETECT <i /> INVESTIGATE <i /> VERIFY
                          </span>
                        </div>
                      </section>

                      <FactoryDigitalTwin machines={data.machine_summary} alerts={data.alerts} />

                      <section className="nx-section-head">
                        <div>
                          <div className="nx-kicker">
                            PERFORMANCE SNAPSHOT
                          </div>
                          <h2>Resource overview</h2>
                        </div>

                        <span className="nx-updated">
                          <span className="nx-pulse-dot" />
                          Latest available dataset
                        </span>
                      </section>

                      <section className="nx-kpi-grid">
                        <Kpi
                          icon={Zap}
                          label="Electricity consumed"
                          value={number(k!.electricity_kwh)}
                          unit="kWh"
                          foot={
                            money(k!.estimated_electricity_cost_inr) +
                            " estimated cost"
                          }
                          accent="amber"
                          index={0}
                        />

                        <Kpi
                          icon={Waves}
                          label="Water consumed"
                          value={number(k!.water_liters)}
                          unit="litres"
                          foot="Across monitored processes"
                          accent="blue"
                          index={1}
                        />

                        <Kpi
                          icon={Flame}
                          label="Fuel consumed"
                          value={number(k!.fuel_kg)}
                          unit="kg"
                          foot="Thermal process demand"
                          accent="orange"
                          index={2}
                        />

                        <Kpi
                          icon={Gauge}
                          label="Specific energy"
                          value={k!.sec_kwh_per_unit?.toFixed(2) ?? "N/A"}
                          unit="kWh / unit"
                          foot={number(k!.production_units) + " units produced"}
                          accent="violet"
                          index={3}
                        />
                      </section>

                      <OverviewCharts data={data} k={k!} />

                      <section className="nx-bottom-grid">
                        <Signals
                          data={data}
                          compact
                          onViewAll={() => setTab("Signals")}
                        />

                        <div className="nx-panel nx-economics">
                          <div className="nx-panel-head">
                            <div>
                              <div className="nx-kicker">
                                PLANT INTELLIGENCE
                              </div>
                              <h3>At a glance</h3>
                            </div>

                            <span className="nx-panel-icon">
                              <BarChart3 size={17} />
                            </span>
                          </div>

                          <div className="nx-economy-total">
                            <small>ESTIMATED ELECTRICITY COST</small>
                            <b>{money(k!.estimated_electricity_cost_inr)}</b>
                            <span>
                              <TrendingDown size={13} />
                              Illustrative tariff model
                            </span>
                          </div>

                          <div className="nx-economy-list">
                            <div>
                              <span>Readings analysed</span>
                              <b>{number(data.rows)}</b>
                            </div>

                            <div>
                              <span>Machines monitored</span>
                              <b>{data.machine_summary.length}</b>
                            </div>

                            <div>
                              <span>Open signals</span>
                              <b className="nx-highlight-number">
                                {data.alerts.length}
                              </b>
                            </div>
                          </div>

                          <div className="nx-footnote">
                            <ShieldCheck size={15} />
                            Cost uses an illustrative tariff of â‚¹8/kWh.
                            Update to your site's tariff before business use.
                          </div>
                        </div>
                      </section>
                    </>
                  )}

                  {tab === "Factory Digital Twin" && (
                    <motion.div
                      initial={{ opacity: 0, clipPath: "inset(0 0 100% 0)" }}
                      animate={{ opacity: 1, clipPath: "inset(0 0 0% 0)" }}
                      transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
                      className="nx-twin-page-reveal"
                    >
                      <FactoryDigitalTwin machines={data.machine_summary} alerts={data.alerts} />
                    </motion.div>
                  )}

                  {tab === "Data" && (
                    <section className="nx-panel nx-workbench nx-data-page">
                      <div className="nx-workbench-intro">
                        <div className="nx-feature-icon verify"><Database size={22}/></div>
                        <div>
                          <div className="nx-kicker">DATA OPERATIONS / INGESTION</div>
                          <h2>Bring your factory readings into the workspace.</h2>
                          <p>Upload a CSV or Excel workbook with the required machine-level readings. The backend validates the columns and values before replacing the active dataset.</p>
                        </div>
                      </div>
                      <div className="nx-data-upload-card">
                        <div className="nx-data-upload-icon"><FileUp size={25}/></div>
                        <b>{uploading ? "Processing your dataset…" : "Import factory data"}</b>
                        <span>Supported formats: CSV and XLSX</span>
                        <label className="nx-primary nx-data-upload-action">
                          <FileUp size={16}/> Choose data file
                          <input type="file" accept=".csv,.xlsx" hidden disabled={uploading} onChange={e => { void upload(e.target.files?.[0]); e.currentTarget.value = ""; }}/>
                        </label>
                        <small>Required fields: timestamp, department, machine, electricity_kwh, water_liters, fuel_kg, production_output, operating_status, temperature_c.</small>
                      </div>
                      {data && <div className="nx-data-summary">
                        <div><span>ACTIVE SOURCE</span><b>{data.source}</b></div>
                        <div><span>READINGS</span><b>{number(data.rows)}</b></div>
                        <div><span>MACHINES</span><b>{data.machine_summary.length}</b></div>
                        <button className="nx-secondary" onClick={() => void loadDemo()} disabled={busy}>Restore demo dataset</button>
                      </div>}
                    </section>
                  )}

                  {tab === "Resources" && (
                    <>
                      <OverviewCharts data={data} k={k!} />

                      <section className="nx-panel nx-table-panel">
                        <div className="nx-panel-head">
                          <div>
                            <div className="nx-kicker">
                              ASSET PERFORMANCE
                            </div>
                            <h3>Machine and process breakdown</h3>
                            <p>
                              Compare resource intensity across monitored assets.
                            </p>
                          </div>

                          <span className="nx-record-count">
                            {filteredMachines.length} ASSETS
                          </span>
                        </div>

                        <div className="nx-table-tools">
                          <div className="nx-search">
                            <Search size={15} />
                            <input
                              placeholder="Search machine or department"
                              value={query}
                              onChange={e => setQuery(e.target.value)}
                            />
                          </div>
                        </div>

                        <MachineTable machines={filteredMachines} />
                      </section>
                    </>
                  )}

                  {tab === "Signals" && (
                    <Signals data={data} compact={false} />
                  )}

                  {tab === "AI Detective" && (
                    <section className="nx-panel nx-workbench">
                      <div className="nx-workbench-intro">
                        <div className="nx-feature-icon detective">
                          <BrainCircuit size={22} />
                        </div>

                        <div>
                          <div className="nx-kicker">
                            EXPLAINABLE ROOT-CAUSE LEADS
                          </div>

                          <h2>Investigate a machine signal.</h2>

                          <p>
                            Examine current readings and review evidence-backed
                            hypotheses and engineering checks. This tool does
                            not diagnose faults or control equipment.
                          </p>
                        </div>
                      </div>

                      <div className="nx-result-block" style={{ marginBottom: 22 }}>
                        <div className="nx-result-summary"><ShieldCheck size={17}/> How the Detective reasons</div>
                        <p>Rules collect measurable evidence first. The optional LLM explains those findings; it cannot create or change detections. If the model API is unavailable, a plain-language fallback is shown.</p>
                        <button className="nx-secondary" onClick={() => void loadDetectiveProof()} disabled={proofBusy}>
                          {proofBusy ? "Running fault-injection proof…" : "Run accuracy proof"} <BarChart3 size={15}/>
                        </button>
                        {detectiveProof && (
                          <div className="nx-result-block">
                            <div className="nx-result-summary">SIMULATED FAULT-INJECTION RESULTS — not field accuracy</div>
                            <div className="nx-simulation-results">
                              <div><small>PLANTED FAULTS</small><b>{detectiveProof.planted_faults}</b></div>
                              <div><small>DETECTED</small><b>{detectiveProof.confusion.true_positives}</b></div>
                              <div><small>FALSE ALARMS</small><b>{detectiveProof.confusion.false_positives}</b></div>
                              <div><small>MISSED</small><b>{detectiveProof.confusion.false_negatives}</b></div>
                            </div>
                            <p>Precision {detectiveProof.metrics.precision_percent}% · Recall {detectiveProof.metrics.recall_percent}% · Accuracy {detectiveProof.metrics.accuracy_percent}%</p>
                            <small>{detectiveProof.method}</small>
                            {detectiveProof.resource_cases.map((item: any) => (
                              <article className="nx-hypothesis" key={item.machine}>
                                <div className="nx-hypothesis-head"><b>{item.machine} · {item.resource}</b><span>{item.status}</span></div>
                                <p>Normal {item.normal} {item.unit} → planted fault {item.fault} {item.unit}</p>
                              </article>
                            ))}
                            <article className="nx-hypothesis">
                              <b>Baseline verification example</b>
                              <p>{detectiveProof.verification_example.baseline_formula}: 200 units = {detectiveProof.verification_example.expected_kwh} kWh. Actual {detectiveProof.verification_example.actual_kwh} kWh = {detectiveProof.verification_example.below_baseline_kwh} kWh below baseline.</p>
                              <small>{detectiveProof.verification_example.label}</small>
                            </article>
                            <article className="nx-hypothesis">
                              <b>Demo story · {detectiveProof.story.machine}</b>
                              <p>OFF draw {detectiveProof.story.initial_electricity_kwh} kWh → engineer confirms {detectiveProof.story.engineer_confirmed_cause} → post-action {detectiveProof.story.post_action_electricity_kwh} kWh.</p>
                              <small>{detectiveProof.story.qualification}</small>
                            </article>
                          </div>
                        )}
                      </div>

                      <div className="nx-control-row">
                        <label>
                          SELECT MACHINE

                          <select
                            value={selectedMachine}
                            onChange={e => setSelectedMachine(e.target.value)}
                          >
                            {data.machine_summary.map((m: any) => (
                              <option key={m.machine} value={m.machine}>
                                {m.machine}
                              </option>
                            ))}
                          </select>
                        </label>

                        <button
                          className="nx-primary"
                          onClick={() => void runInvestigation()}
                          disabled={investigating}
                        >
                          {investigating
                            ? "Investigatingâ€¦"
                            : "Run investigation"}
                          <BrainCircuit size={16} />
                        </button>
                      </div>

                      {investigation && (
                        <div className="nx-result-block">
                          <div className="nx-result-summary">
                            <ShieldCheck size={17} />
                            {investigation.summary}
                          </div>
                          <article className="nx-hypothesis">
                            <b>Detective explanation · {investigation.explanation_source === "llm" ? "LLM" : "plain fallback"}</b>
                            <p>{investigation.explanation}</p>
                          </article>

                          {investigation.hypotheses?.length ? (
                            investigation.hypotheses.map(
                              (h: any, i: number) => (
                                <article
                                  className="nx-hypothesis"
                                  key={i}
                                >
                                  <div className="nx-hypothesis-head">
                                    <b>{h.cause}</b>
                                    <span>{h.confidence} confidence</span>
                                  </div>

                                  <p>{h.why}</p>

                                  <ul>
                                    {h.checks.map((c: string) => (
                                      <li key={c}>{c}</li>
                                    ))}
                                  </ul>
                                </article>
                              )
                            )
                          ) : (
                            <p className="nx-empty-copy">
                              No configured screening rule found a strong lead.
                              Review data coverage and the site baseline.
                            </p>
                          )}
                        </div>
                      )}
                    </section>
                  )}

                  {tab === "Recommendations" && (
                    <section className="nx-panel nx-workbench">
                      <div className="nx-workbench-intro">
                        <div className="nx-feature-icon actions">
                          <Leaf size={22} />
                        </div>

                        <div>
                          <div className="nx-kicker">
                            EVIDENCE-LINKED ENGINEERING ACTIONS
                          </div>

                          <h2>Prioritised efficiency opportunities.</h2>

                          <p>
                            Every action is linked to a detected signal.
                            Estimates are screening opportunities, not
                            guaranteed savings.
                          </p>
                        </div>
                      </div>

                      <button
                        className="nx-primary"
                        onClick={() => void loadRecommendations()}
                        disabled={loadingRecommendations}
                      >
                        {loadingRecommendations ? "Loading recommendations…" : "Refresh recommendations"}
                        <RefreshCw size={15} />
                      </button>

                      {recommendationItems.length ? (
                        <div className="nx-recommendation-list">
                          {recommendationItems.map((item: any) => (
                            <article
                              className="nx-recommendation"
                              key={item.id}
                            >
                              <div className="nx-recommendation-icon">
                                <Leaf size={18} />
                              </div>

                              <div className="nx-recommendation-body">
                                <div className="nx-hypothesis-head">
                                  <b>
                                    {item.machine} Â· {item.signal}
                                  </b>
                                  <span>{item.priority} priority</span>
                                </div>

                                <p>{item.action}</p>
                                <small>{item.evidence}</small>

                                <div className="nx-opportunity">
                                  Estimated opportunity
                                  <b>
                                    {number(
                                      item.estimated_opportunity_kwh || 0
                                    )}{" "}
                                    kWh
                                  </b>
                                </div>

                                <small>{item.qualification}</small>
                              </div>
                            </article>
                          ))}
                        </div>
                      ) : (
                        <div className="nx-empty-state">
                          <Leaf size={25} />
                          <b>Your action list is ready to generate.</b>
                          <span>
                            {loadingRecommendations ? "Loading recommendations…" : "Refresh recommendations"} to load evidence-linked
                            opportunities from the backend.
                          </span>
                        </div>
                      )}
                    </section>
                  )}

                  {tab === "Verification" && (
                    <section className="nx-panel nx-workbench">
                      <div className="nx-workbench-intro">
                        <div className="nx-feature-icon verify">
                          <ShieldCheck size={22} />
                        </div>

                        <div>
                          <div className="nx-kicker">
                            BASELINE-ADJUSTED OBSERVATION
                          </div>

                          <h2>Prove what changed.</h2>

                          <p>
                            Capture a baseline, load a later dataset, then
                            compare. Results show observed changes, not proof
                            that an intervention caused them. Baselines are
                            held in memory and reset when the backend restarts.
                          </p>
                        </div>
                      </div>

                      <div className="nx-verification-actions">
                        <button
                          className="nx-primary"
                          onClick={() => void saveBaseline()}
                          disabled={verifying}
                        >
                          Capture current baseline
                          <ShieldCheck size={15} />
                        </button>

                        <button
                          className="nx-secondary"
                          onClick={() => void compareBaseline()}
                          disabled={!baseline || verifying}
                        >
                          Compare active dataset
                          <BarChart3 size={15} />
                        </button>
                      </div>

                      {baseline && (
                        <div className="nx-result-summary">
                          <CheckCircle2 size={17} />
                          Baseline saved: {baseline.label} Â·{" "}
                          {number(baseline.rows)} readings
                        </div>
                      )}

                      {verification && (
                        <div className="nx-result-block">
                          <div className="nx-result-summary">
                            <ShieldCheck size={17} />
                            Comparison status: {verification.status}.{" "}
                            {verification.interpretation}
                          </div>

                          <div className="nx-table-wrap">
                            <table className="nx-table">
                              <thead>
                                <tr>
                                  <th>METRIC</th>
                                  <th>BASELINE</th>
                                  <th>CURRENT</th>
                                  <th>REDUCTION</th>
                                </tr>
                              </thead>

                              <tbody>
                                {Object.entries(
                                  verification.metrics
                                ).map(([key, value]: any) => (
                                  <tr key={key}>
                                    <td>
                                      <b>{key.replace(/_/g, " ")}</b>
                                    </td>

                                    <td>{value.baseline ?? "â€”"}</td>
                                    <td>{value.current ?? "â€”"}</td>

                                    <td>
                                      {value.reduction_percent === null
                                        ? "â€”"
                                        : value.reduction_percent + "%"}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </section>
                  )}

                  {tab === "What-if Lab" && (
                    <section className="nx-panel nx-workbench">
                      <div className="nx-workbench-intro">
                        <div className="nx-feature-icon scenario">
                          <Settings2 size={22} />
                        </div>

                        <div>
                          <div className="nx-kicker">
                            COUNTERFACTUAL FACTORY LAB
                          </div>

                          <h2>What could a better day look like?</h2>

                          <p>
                            Adjust resource-reduction assumptions to estimate
                            potential impact. These are scenario estimates,
                            not measured or verified savings.
                          </p>
                        </div>
                      </div>

                      <div className="nx-scenario-grid">
                        {(
                          ["electricity", "water", "fuel"] as const
                        ).map(key => (
                          <label className="nx-range-card" key={key}>
                            <span>
                              {key === "electricity" ? (
                                <Zap size={17} />
                              ) : key === "water" ? (
                                <Waves size={17} />
                              ) : (
                                <Flame size={17} />
                              )}

                              {key[0].toUpperCase() + key.slice(1)} reduction
                            </span>

                            <b>
                              {scenario[key]}
                              <small>%</small>
                            </b>

                            <input
                              type="range"
                              min="0"
                              max="50"
                              value={scenario[key]}
                              onChange={e =>
                                setScenario({
                                  ...scenario,
                                  [key]: Number(e.target.value)
                                })
                              }
                            />

                            <div className="nx-range-scale">
                              <small>0%</small>
                              <small>50%</small>
                            </div>
                          </label>
                        ))}
                      </div>

                      <button
                        className="nx-primary"
                        onClick={() => void runSimulation()}
                        disabled={simulating}
                      >
                        {simulating ? "Calculating scenario…" : "Calculate scenario"}
                        <ArrowUpRight size={16} />
                      </button>

                      {simulation && (
                        <div className="nx-simulation-results">
                          <div>
                            <small>ELECTRICITY REDUCTION</small>
                            <b>
                              {number(simulation.electricity_saved_kwh)} kWh
                            </b>
                          </div>

                          <div>
                            <small>WATER REDUCTION</small>
                            <b>
                              {number(simulation.water_saved_liters)} L
                            </b>
                          </div>

                          <div>
                            <small>FUEL REDUCTION</small>
                            <b>
                              {number(simulation.fuel_saved_kg)} kg
                            </b>
                          </div>

                          <div>
                            <small>ILLUSTRATIVE COST AVOIDANCE</small>
                            <b>
                              {money(simulation.electricity_cost_avoided_inr)}
                            </b>
                          </div>

                          <p>{simulation.assumption}</p>
                        </div>
                      )}
                    </section>
                  )}
                </>
              )}

              <footer className="nx-footer">
                <span>
                  PRAVAHA NEXUS <i>Â·</i> INDUSTRIAL RESOURCE INTELLIGENCE
                </span>

                <span>
                  <ShieldCheck size={14} />
                  HUMAN-IN-THE-LOOP DECISION SUPPORT
                </span>
              </footer>
            </motion.div>
          </AnimatePresence>
        </div>
      </main>
    </div>
  );
}

function Kpi({
  icon: Icon,
  label,
  value,
  unit,
  foot,
  accent,
  index
}: any) {
  return (
    <motion.article
      className={`nx-kpi nx-${accent}`}
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.07, duration: 0.45 }}
      whileHover={{ y: -5, transition: { duration: 0.2 } }}
    >
      <div className="nx-kpi-top">
        <span>{label}</span>
        <span className="nx-kpi-icon">
          <Icon size={18} />
        </span>
      </div>

      <div className="nx-kpi-value">
        {value}
        <small>{unit}</small>
      </div>

      <div className="nx-kpi-foot">
        <ArrowDownRight size={14} />
        {foot}
      </div>

      <div className="nx-kpi-decoration" />
    </motion.article>
  );
}

function OverviewCharts({
  data,
  k
}: {
  data: Data;
  k: Data["kpis"];
}) {
  return (
    <section className="nx-chart-grid">
      <div className="nx-panel nx-chart-panel">
        <div className="nx-panel-head">
          <div>
            <div className="nx-kicker">CONSUMPTION TREND</div>
            <h3>Electricity profile</h3>
            <p>
              Hourly resource demand across the latest 72-hour window.
            </p>
          </div>

          <span className="nx-chart-period">
            LAST 72 HOURS <span />
          </span>
        </div>

        <div className="nx-chart">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data.hourly}>
              <defs>
                <linearGradient
                  id="nxEnergyFill"
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop
                    offset="0%"
                    stopColor="#11a88a"
                    stopOpacity={0.25}
                  />
                  <stop
                    offset="100%"
                    stopColor="#11a88a"
                    stopOpacity={0}
                  />
                </linearGradient>
              </defs>

              <CartesianGrid
                stroke="#e8eeeb"
                strokeDasharray="3 5"
                vertical={false}
              />

              <XAxis
                dataKey="hour"
                tick={{ fill: "#87958e", fontSize: 10 }}
                axisLine={false}
                tickLine={false}
                interval={11}
              />

              <YAxis
                tick={{ fill: "#87958e", fontSize: 10 }}
                axisLine={false}
                tickLine={false}
                width={38}
              />

              <Tooltip
                contentStyle={{
                  background: "#fff",
                  border: "1px solid #e4ebe6",
                  borderRadius: 12,
                  boxShadow: "0 12px 30px #172d2415",
                  fontSize: 12
                }}
              />

              <Area
                type="monotone"
                dataKey="electricity_kwh"
                stroke="#0a9879"
                strokeWidth={2.5}
                fill="url(#nxEnergyFill)"
                activeDot={{
                  r: 5,
                  strokeWidth: 0,
                  fill: "#0a9879"
                }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="nx-panel nx-chart-side">
        <div className="nx-panel-head">
          <div>
            <div className="nx-kicker">OUTPUT EFFICIENCY</div>
            <h3>Production context</h3>
          </div>

          <span className="nx-panel-icon">
            <Factory size={17} />
          </span>
        </div>

        <div className="nx-production-value">
          <b>{number(k.production_units)}</b>
          <small>UNITS PRODUCED</small>
        </div>

        <div className="nx-production-meter">
          <span
            style={{
              width: `${Math.min(
                100,
                Math.max(
                  4,
                  (k.production_units /
                    Math.max(1, k.production_units + 1000)) *
                    100
                )
              )}%`
            }}
          />
        </div>

        <div className="nx-production-foot">
          <span>Specific energy</span>

          <b>
            {k.sec_kwh_per_unit?.toFixed(2) ?? "N/A"}{" "}
            <small>kWh / unit</small>
          </b>
        </div>

        <div className="nx-chart-side-note">
          <Zap size={15} />
          Track intensity alongside production volume to understand
          efficiency shifts.
        </div>
      </div>
    </section>
  );
}

function Signals({
  data,
  compact,
  onViewAll
}: {
  data: Data;
  compact: boolean;
  onViewAll?: () => void;
}) {
  const items = compact ? data.alerts.slice(0, 4) : data.alerts;

  return (
    <section className="nx-panel nx-signals-panel">
      <div className="nx-panel-head">
        <div>
          <div className="nx-kicker">
            WATCHER / EVIDENCE-LED DETECTION
          </div>

          <h3>
            {compact
              ? "Signals to look at"
              : "Signals requiring investigation"}
          </h3>

          <p>
            {compact
              ? "A short list of the latest detected patterns."
              : "Review detected patterns and their supporting evidence."}
          </p>
        </div>

        <span className="nx-signal-count">
          {data.alerts.length} <small>OPEN</small>
        </span>
      </div>

      {items.length ? (
        <div className="nx-signal-list">
          {items.map(a => (
            <article className="nx-signal-row" key={a.id}>
              <span
                className={`nx-severity-icon ${a.severity?.toLowerCase()}`}
              >
                <AlertTriangle size={16} />
              </span>

              <div className="nx-signal-copy">
                <div className="nx-signal-title">
                  <b>{a.category}</b>
                  <span>{a.machine}</span>
                </div>

                <p>{a.message}</p>
                <small>{a.evidence}</small>

                <div className="nx-signal-action">
                  <Leaf size={13} />
                  {a.recommendation}
                </div>
              </div>

              <span
                className={`nx-severity-tag ${a.severity?.toLowerCase()}`}
              >
                {a.severity}
              </span>
            </article>
          ))}
        </div>
      ) : (
        <div className="nx-no-signals">
          <CheckCircle2 size={20} />
          <b>No signals detected</b>
          <span>The current dataset has no open signals.</span>
        </div>
      )}

      {compact && onViewAll && (
        <button className="nx-text-button" onClick={onViewAll}>
          View all signals <ArrowRight size={14} />
        </button>
      )}
    </section>
  );
}

function MachineTable({ machines }: { machines: any[] }) {
  return (
    <div className="nx-table-wrap">
      <table className="nx-table">
        <thead>
          <tr>
            <th>MACHINE / PROCESS</th>
            <th>ELECTRICITY</th>
            <th>WATER</th>
            <th>FUEL</th>
            <th>OUTPUT</th>
            <th>SEC</th>
          </tr>
        </thead>

        <tbody>
          {machines.map((m: any) => (
            <tr key={m.machine}>
              <td>
                <b>{m.machine}</b>
                <small>{m.department}</small>
              </td>

              <td>
                {number(m.electricity_kwh)} <small>kWh</small>
              </td>

              <td>
                {number(m.water_liters)} <small>L</small>
              </td>

              <td>
                {number(m.fuel_kg)} <small>kg</small>
              </td>

              <td>{number(m.production_output)}</td>
              <td>{m.sec_kwh_per_unit ?? "â€”"}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {machines.length === 0 && (
        <div className="nx-empty-copy">
          No machines match that search.
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [light, setLight] = useState(true);
  const [authReady, setAuthReady] = useState(false);
  const [entered, setEntered] = useState(false);
  const [signedOut, setSignedOut] = useState(false);
  const [route, setRoute] = useState(window.location.pathname);

  useEffect(() => {
    const syncRoute = () => setRoute(window.location.pathname);
    window.addEventListener("popstate", syncRoute);
    return () => window.removeEventListener("popstate", syncRoute);
  }, []);

  useEffect(() => {
    const token =
      localStorage.getItem("pravaha_access_token") ||
      sessionStorage.getItem("pravaha_access_token");

    if (!token) {
      setAuthReady(true);
      return;
    }

    api
      .get("/api/auth/me")
      .then(() => setEntered(true))
      .catch(() => {
        localStorage.removeItem("pravaha_access_token");
        sessionStorage.removeItem("pravaha_access_token");
      })
      .finally(() => setAuthReady(true));
  }, []);

  if (!authReady) {
    return (
      <div className="nx-auth-loading">
        <span />
        Restoring secure workspace session
      </div>
    );
  }

  const navigate = (path: string) => {
    window.history.pushState({}, "", path);
    window.dispatchEvent(new PopStateEvent("popstate"));
    setRoute(path);
  };

  const logout = () => {
    localStorage.removeItem("pravaha_access_token");
    sessionStorage.removeItem("pravaha_access_token");
    setEntered(false);
    setSignedOut(true);
    navigate("/signed-out");
  };

  if (signedOut || route === "/signed-out") {
    return <SignedOutPage onSignIn={() => { setSignedOut(false); navigate("/"); }} />;
  }

  if (!entered) {
    return (
      <AuthExperience
        light={light}
        onTheme={() => setLight(v => !v)}
        onAuthenticated={() => { setEntered(true); setSignedOut(false); navigate("/overview"); }}
      />
    );
  }

  if (route === "/account" || route === "/account/profile") {
    return <AccountCenter mode="profile" onBack={() => navigate("/overview")} onLogout={logout} />;
  }

  if (route === "/account/security") {
    return <AccountCenter mode="security" onBack={() => navigate("/account")} onLogout={logout} />;
  }

  if (route === "/logout") {
    return <LogoutPage onCancel={() => navigate("/overview")} onConfirm={logout} />;
  }

  return <Dashboard onLogout={logout} />;
}

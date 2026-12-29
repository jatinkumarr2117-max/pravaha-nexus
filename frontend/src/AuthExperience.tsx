import { useState } from "react";
import axios from "axios";
import { AnimatePresence, motion } from "framer-motion";
import { Activity, ArrowLeft, ArrowRight, Eye, EyeOff, Factory, Fingerprint, LockKeyhole, Mail, ShieldCheck, Sparkles, Waves } from "lucide-react";

type User = { id:string; email:string; full_name:string; role:"Admin"|"Engineer"|"Operator" };
type Props = { light:boolean; onTheme:()=>void; onAuthenticated:(user:User)=>void };
const api = axios.create({baseURL:import.meta.env.VITE_API_URL || "http://127.0.0.1:8000"});

export default function AuthExperience({light,onTheme,onAuthenticated}:Props){
 const [page,setPage]=useState<"welcome"|"login">("welcome");
 const [email,setEmail]=useState("");
 const [password,setPassword]=useState("");
 const [remember,setRemember]=useState(false);
 const [showPassword,setShowPassword]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const enter=()=>{setError("");setPage("login")};
 const back=()=>{setError("");setPassword("");setPage("welcome")};
 const submit=async(e:React.FormEvent)=>{
  e.preventDefault();setBusy(true);setError("");
  try{
   const response=await api.post("/api/auth/login",{email,password,remember_me:remember});
   const token=response.data.access_token as string;
   localStorage.removeItem("pravaha_access_token");sessionStorage.removeItem("pravaha_access_token");
   (remember?localStorage:sessionStorage).setItem("pravaha_access_token",token);
   onAuthenticated(response.data.user as User);
  }catch(err:any){
   const status=err?.response?.status;
   setError(status===401?"The email or password is incorrect. Check your details and try again.":err?.response?.data?.detail||"Unable to connect to the secure sign-in service. Please try again.");
  }finally{setBusy(false)}
 };
 return <div className={light?"auth-root light":"auth-root"}>
  <div className="auth-noise"/><div className="auth-glow auth-glow-a"/><div className="auth-glow auth-glow-b"/>
  <header className="auth-topbar">
   <div className="auth-brand"><span className="auth-brand-mark"><Activity size={21}/></span><span><b>PRAVAHA <i>NEXUS</i></b><small>INDUSTRIAL RESOURCE INTELLIGENCE</small></span></div>
   <div className="auth-top-actions"><span className="auth-status"><span className="live-dot"/> SYSTEM OPERATIONAL</span><button className="glass-icon" onClick={onTheme} aria-label="Toggle theme">{light?"◐":"☼"}</button></div>
  </header>
  <AnimatePresence mode="wait">
   {page==="welcome"?<motion.main key="welcome" className="auth-welcome" initial={{opacity:0,filter:"blur(12px)"}} animate={{opacity:1,filter:"blur(0px)"}} exit={{opacity:0,scale:.96,filter:"blur(10px)"}} transition={{duration:.55}}>
    <section className="welcome-copy">
     <motion.div className="eyebrow mint" initial={{opacity:0,y:18}} animate={{opacity:1,y:0}} transition={{delay:.2}}><Sparkles size={14}/> THE INTELLIGENCE LAYER FOR INDUSTRY</motion.div>
     <motion.h1 initial={{opacity:0,y:30}} animate={{opacity:1,y:0}} transition={{delay:.28,duration:.85}}>See the invisible.<br/><span>Change the outcome.</span></motion.h1>
     <motion.p initial={{opacity:0}} animate={{opacity:1}} transition={{delay:.55}}>One connected intelligence layer for electricity, water, fuel and process performance. Detect abnormal patterns, investigate the evidence and verify every improvement.</motion.p>
     <motion.div className="welcome-cta-row" initial={{opacity:0,y:16}} animate={{opacity:1,y:0}} transition={{delay:.7}}>
      <button className="primary cta" onClick={enter}>Enter the command centre <ArrowRight size={17}/></button>
      <span><ShieldCheck size={15}/> Secure, role-based workspace</span>
     </motion.div>
     <div className="welcome-stats"><div><b>03</b><small>RESOURCE STREAMS</small></div><div><b>08</b><small>PROCESS ASSETS</small></div><div><b>05</b><small>INTELLIGENCE STAGES</small></div></div>
    </section>
    <section className="welcome-visual" aria-label="Animated industrial intelligence portal">
     <div className="portal-aura"/><div className="portal-orbit orbit-a"/><div className="portal-orbit orbit-b"/><div className="portal-orbit orbit-c"/>
     <div className="portal-glass"><div className="portal-glass-inner"><Factory size={55}/><b>NX / CORE</b><small>RESOURCE INTELLIGENCE</small></div></div>
     <div className="portal-data data-a"><span className="live-dot"/> RESOURCE PULSE <b>LIVE SIGNALS</b></div>
     <div className="portal-data data-b"><Waves size={14}/> PROCESS FLOW <b>03 STREAMS</b></div>
     <span className="portal-particle pp-a"/><span className="portal-particle pp-b"/><span className="portal-particle pp-c"/><span className="portal-particle pp-d"/>
     <div className="portal-caption">COLLECT <i/> DETECT <i/> INVESTIGATE <i/> VERIFY</div>
    </section>
    <motion.div className="welcome-bottomline" initial={{opacity:0}} animate={{opacity:1}} transition={{delay:1}}>PS10 · Q010 <span>SEE THE WASTE. FIND THE CAUSE. PROVE THE IMPROVEMENT.</span></motion.div>
   </motion.main>:<motion.main key="login" className="auth-login" initial={{opacity:0,x:45,filter:"blur(10px)"}} animate={{opacity:1,x:0,filter:"blur(0px)"}} exit={{opacity:0,x:-30,filter:"blur(8px)"}} transition={{duration:.55,ease:[.2,.8,.2,1]}}>
    <section className="login-story">
     <button className="back-link" onClick={back}><ArrowLeft size={15}/> Back to welcome</button>
     <div className="login-story-core"><div className="login-emblem"><Fingerprint size={38}/></div><div className="eyebrow mint">IDENTITY VERIFIED AT THE EDGE</div><h1>Your workspace.<br/><span>Your intelligence.</span></h1><p>Sign in with the account provisioned by your workspace administrator. Your permissions are assigned securely by the server.</p>
      <div className="login-assurance"><div><ShieldCheck size={17}/><span><b>Protected access</b><small>Signed, expiring sessions</small></span></div><div><LockKeyhole size={17}/><span><b>Role-based permissions</b><small>Admin · Engineer · Operator</small></span></div></div>
     </div>
     <div className="login-story-footer">PRAVAHA NEXUS / INDUSTRIAL RESOURCE INTELLIGENCE</div>
    </section>
    <section className="login-panel-wrap">
     <motion.div className="login-panel" initial={{opacity:0,y:20,scale:.98}} animate={{opacity:1,y:0,scale:1}} transition={{delay:.18,duration:.6}}>
      <div className="login-panel-head"><div className="login-lock"><LockKeyhole size={20}/></div><div className="eyebrow mint">SECURE WORKSPACE ACCESS</div><h2>Welcome back.</h2><p>Enter your credentials to continue.</p></div>
      <form onSubmit={submit} className="login-form">
       <label>WORK EMAIL<div className="auth-input-wrap"><Mail size={16}/><input type="email" autoComplete="username" placeholder="name@company.com" value={email} onChange={e=>setEmail(e.target.value)} required/></div></label>
       <label>PASSWORD<div className="auth-input-wrap"><LockKeyhole size={16}/><input type={showPassword?"text":"password"} autoComplete="current-password" placeholder="Enter your password" value={password} onChange={e=>setPassword(e.target.value)} required/><button type="button" className="password-toggle" onClick={()=>setShowPassword(!showPassword)} aria-label={showPassword?"Hide password":"Show password"}>{showPassword?<EyeOff size={16}/>:<Eye size={16}/>}</button></div></label>
       <div className="login-options"><label className="remember-option"><input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)}/> Keep me signed in</label><span>Session expires automatically</span></div>
       {error&&<motion.div className="auth-error" initial={{opacity:0,y:-7}} animate={{opacity:1,y:0}}>{error}</motion.div>}
       <button className="primary login-submit" type="submit" disabled={busy}>{busy?<><span className="auth-spinner"/> Authenticating securely…</>:<>Sign in to workspace <ArrowRight size={16}/></>}</button>
      </form>
      <div className="login-divider"><span/> <small>WORKSPACE IDENTITY</small> <span/></div>
      <div className="login-help"><ShieldCheck size={15}/><span>Accounts are created and managed by your PRAVAHA administrator. <b>Need access or a password reset? Contact your administrator.</b></span></div>
      <div className="login-panel-foot">ENCRYPTED SESSION · NO PUBLIC REGISTRATION</div>
     </motion.div>
    </section>
   </motion.main>:null}
  </AnimatePresence>
 </div>;
}

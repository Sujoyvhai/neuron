import { useEffect, useRef, useState } from "react";
import Chat from "./Chat.jsx";

const MODEL = "Nouron V1";
const HELP = `Commands
/learn <text>  Teach NEURON something new
/remember <text>  Save a personal note
/recall <word>  Search what you saved
/knowledge  Show everything saved
/export  Download your knowledge as JSON
/help  Show this list

/forget, /correct and /import arrive with the backend.`;
const IDEAS = [
  "/learn Networking lets devices share resources and communicate.",
  "/recall networking",
  "/knowledge",
  "Write a Python program to check a prime number",
];
export const uid = () => Math.random().toString(36).slice(2, 10);
export const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
export const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const sha = async (t) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))]
    .map((b) => b.toString(16).padStart(2, "0")).join("");
const newChat = () => ({ id: uid(), title: "New chat", messages: [] });

export function Logo({ size = 30 }) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden="true">
      <g stroke="var(--accent)" strokeWidth="2" strokeLinecap="round">
        <line x1="20" y1="20" x2="7" y2="9" /><line x1="20" y1="20" x2="34" y2="11" />
        <line x1="20" y1="20" x2="10" y2="33" /><line x1="20" y1="20" x2="33" y2="31" />
      </g>
      {[[7, 9], [34, 11], [10, 33], [33, 31]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="3.4" fill="var(--accent)" />)}
      <circle cx="20" cy="20" r="6.5" fill="var(--signal)" />
    </svg>
  );
}

function Network() {
  const ref = useRef(null);
  useEffect(() => {
    const cv = ref.current, ctx = cv.getContext("2d");
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w, h, raf, mx = -999, my = -999;
    const pts = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), vx: (Math.random() - .5) * 4e-4, vy: (Math.random() - .5) * 4e-4 }));
    const size = () => { w = cv.width = cv.offsetWidth; h = cv.height = cv.offsetHeight; };
    const move = (e) => { const r = cv.getBoundingClientRect(); mx = e.clientX - r.left; my = e.clientY - r.top; };
    const draw = () => {
      const st = getComputedStyle(document.documentElement);
      const a = st.getPropertyValue("--accent"), s = st.getPropertyValue("--signal");
      ctx.clearRect(0, 0, w, h);
      pts.forEach((p) => { if (!still) { p.x += p.vx; p.y += p.vy; } if (p.x < 0 || p.x > 1) p.vx *= -1; if (p.y < 0 || p.y > 1) p.vy *= -1; });
      pts.forEach((p, i) => {
        const px = p.x * w, py = p.y * h, m = Math.hypot(px - mx, py - my), hot = m < 180;
        for (let j = i + 1; j < pts.length; j++) {
          const d = Math.hypot(px - pts[j].x * w, py - pts[j].y * h);
          if (d < 140) { ctx.strokeStyle = a; ctx.globalAlpha = (1 - d / 140) * .4; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(pts[j].x * w, pts[j].y * h); ctx.stroke(); }
        }
        if (hot) { ctx.strokeStyle = s; ctx.globalAlpha = (1 - m / 180) * .9; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(mx, my); ctx.stroke(); }
        ctx.globalAlpha = hot ? 1 : .75; ctx.fillStyle = hot ? s : a;
        ctx.beginPath(); ctx.arc(px, py, hot ? 3.5 : 2.2, 0, 7); ctx.fill();
      });
      raf = requestAnimationFrame(draw);
    };
    size(); draw();
    window.addEventListener("resize", size); window.addEventListener("pointermove", move);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", size); window.removeEventListener("pointermove", move); };
  }, []);
  return <canvas ref={ref} className="net" aria-hidden="true" />;
}

function ThemeBtn({ theme, toggle }) {
  return <button className="ghost" onClick={toggle}>{theme === "dark" ? "Light" : "Dark"}</button>;
}

function Landing({ go, theme, toggleTheme }) {
  return (
    <div className="landing">
      <Network />
      <header className="nav">
        <div className="brand"><Logo /><span>NEURON AI</span></div>
        <div className="nav-actions">
          <ThemeBtn theme={theme} toggle={toggleTheme} />
          <button className="ghost" onClick={() => go("login")}>Log in</button>
          <button className="primary" onClick={() => go("signup")}>Sign up</button>
        </div>
      </header>
      <section className="hero">
        <h1>An AI that learns<br />what you teach it.</h1>
        <p>NEURON AI runs on your own computer. Teach it a lesson once, correct it any time, and it answers from what you gave it in Bengali or English.</p>
        <div className="hero-actions">
          <button className="primary big" onClick={() => go("signup")}>Create free account</button>
          <button className="ghost big" onClick={() => go("login")}>I already have an account</button>
        </div>
      </section>
      <section className="points">
        <div><h3>You teach it</h3><p>Add lessons, notes and definitions with /learn. It never treats a guess as a fact.</p></div>
        <div><h3>It remembers</h3><p>Everything is stored permanently, so tomorrow's answer uses today's lesson.</p></div>
        <div><h3>You stay in control</h3><p>Edit, correct or delete any memory. Your data stays on your machine.</p></div>
      </section>
    </div>
  );
}

function Auth({ mode, setMode, onDone, onBack, theme, toggleTheme }) {
  const [f, setF] = useState({ name: "", email: "", password: "" });
  const [err, setErr] = useState("");
  const signup = mode === "signup";
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function submit(e) {
    e.preventDefault(); setErr("");
    const email = f.email.trim().toLowerCase();
    if (signup && !f.name.trim()) return setErr("Enter your name.");
    if (!/^\S+@\S+\.\S+$/.test(email)) return setErr("Enter a valid email address.");
    if (f.password.length < 8) return setErr("Use a password with at least 8 characters.");
    const users = read("n_users", []), hash = await sha(f.password);
    if (signup) {
      if (users.some((u) => u.email === email)) return setErr("This email already has an account. Log in instead.");
      const u = { email, name: f.name.trim(), hash };
      write("n_users", [...users, u]); onDone(u);
    } else {
      const u = users.find((x) => x.email === email && x.hash === hash);
      if (!u) return setErr("Email or password is incorrect.");
      onDone(u);
    }
  }
  return (
    <div className="auth">
      <div className="auth-side">
        <button className="brand link" onClick={onBack}><Logo /><span>NEURON AI</span></button>
        <h2>Your assistant gets smarter every time you teach it.</h2>
        <ThemeBtn theme={theme} toggle={toggleTheme} />
      </div>
      <form className="auth-form" onSubmit={submit} noValidate>
        <h1>{signup ? "Create your account" : "Welcome back"}</h1>
        {signup && <label>Name<input value={f.name} onChange={set("name")} autoComplete="name" /></label>}
        <label>Email<input type="email" value={f.email} onChange={set("email")} autoComplete="email" /></label>
        <label>Password<input type="password" value={f.password} onChange={set("password")} autoComplete={signup ? "new-password" : "current-password"} /></label>
        {err && <div className="error" role="alert">{err}</div>}
        <button className="primary big" type="submit">{signup ? "Sign up" : "Log in"}</button>
        <p className="switch">
          {signup ? "Already have an account?" : "New to NEURON AI?"}{" "}
          <button type="button" className="textbtn" onClick={() => { setErr(""); setMode(signup ? "login" : "signup"); }}>
            {signup ? "Log in" : "Sign up"}
          </button>
        </p>
        <p className="muted">Demo accounts are saved in this browser only. Real accounts arrive with the backend.</p>
      </form>
    </div>
  );
}

export function Rich({ text }) {
  return text.split("```").map((part, i) => {
    if (i % 2 === 0) return <span key={i}>{part}</span>;
    const nl = part.indexOf("\n");
    const lang = nl < 0 ? "" : part.slice(0, nl).trim();
    const code = (nl < 0 ? part : part.slice(nl + 1)).replace(/\n$/, "");
    return (
      <div className="code" key={i}>
        <div className="code-bar"><span>{lang || "code"}</span><button onClick={() => navigator.clipboard.writeText(code)}>Copy</button></div>
        <pre><code>{code}</code></pre>
      </div>
    );
  });
}

export default function App() {
  const [user, setUser] = useState(() => read("n_session", null));
  const [view, setView] = useState("landing");
  const [theme, setTheme] = useState(() => read("n_theme", "dark"));
  useEffect(() => { document.documentElement.dataset.theme = theme; write("n_theme", theme); }, [theme]);
  const toggleTheme = () => setTheme(theme === "dark" ? "light" : "dark");
  const done = (u) => { const s = { email: u.email, name: u.name }; write("n_session", s); setUser(s); };
  const logout = () => { localStorage.removeItem("n_session"); setUser(null); setView("landing"); };
  if (user) return <Chat key={user.email} user={user} theme={theme} toggleTheme={toggleTheme} onLogout={logout} />;
  if (view === "landing") return <Landing go={setView} theme={theme} toggleTheme={toggleTheme} />;
  return <Auth mode={view} setMode={setView} onDone={done} onBack={() => setView("landing")} theme={theme} toggleTheme={toggleTheme} />;
}

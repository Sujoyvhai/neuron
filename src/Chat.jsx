import { useEffect, useMemo, useRef, useState } from "react";
import { Logo, Rich, read, write, uid } from "./App.jsx";

const HELP = `Commands
/learn <text>  Teach NEURON something
/remember <text>  Save a personal note
/project <text>  Set the project brief (every AI reads it first)
/recall <word>  Search saved notes
/knowledge  Show everything saved
/export  Download knowledge as JSON
/help  Show this list`;
const CMDS = [["/learn", "Teach NEURON"], ["/remember", "Save a note"], ["/project", "Set project brief"], ["/recall", "Search notes"], ["/knowledge", "Show saved"], ["/export", "Download JSON"], ["/help", "All commands"]];
const IDEAS = ["Explain my project structure", "/project This is my React + FastAPI app called NEURON AI.", "Write a Python program to check a prime number", "/knowledge"];
const PROVIDERS = [
  { id: "claude", name: "Claude", model: "claude-sonnet-5-5", url: false, link: "https://console.anthropic.com/settings/keys", hint: "Anthropic API key (starts with sk-ant-). Needs credit." },
  { id: "gemini", name: "Gemini", model: "gemini-3.5-flash-lite", url: false, link: "https://aistudio.google.com/apikey", hint: "Google AI Studio key (starts with AIza). Has a free tier." },
  { id: "chatgpt", name: "ChatGPT", model: "gpt-4o-mini", url: false, link: "https://platform.openai.com/api-keys", hint: "OpenAI API key (starts with sk-). API billing is separate from ChatGPT Plus." },
  { id: "copilot", name: "Copilot", model: "openai/gpt-4o-mini", url: "https://models.github.ai/inference", link: "https://github.com/settings/personal-access-tokens", hint: "GitHub token with Models access. Free limits at first." },
  { id: "venice", name: "Venice.ai", model: "llama-3.3-70b", url: false, link: "https://venice.ai/settings/api", hint: "Venice API key." },
];
const SLABEL = { ok: "Connected", limit: "Limit reached", invalid: "Key invalid", model: "Model name problem", error: "Error", untested: "Key added", none: "Not connected" };
// On the hosted site the API runs on the same domain (Netlify Function), so the URL stays empty.
// During local development (npm run dev) it defaults to the Python backend on port 8000.
const OLD_API = "http://localhost:8000";
const LOCAL = typeof location !== "undefined" && /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const backendHelp = (url) => (url ? `Cannot reach the backend at ${url}. If it runs on your computer, start it with: uvicorn main:app --port 8000` : "Cannot reach the NEURON server. Check your internet connection and try again.");
const defaults = () => ({
  apiUrl: LOCAL ? OLD_API : "", apiKey: "", project: "", useLocal: true,
  providers: Object.fromEntries(PROVIDERS.map((p) => [p.id, { on: true, model: "", baseUrl: "", keys: ["", "", "", "", ""] }])),
});
const loadSettings = (p) => { const s = read(p + "settings", {}), d = defaults(); if (!LOCAL && s.apiUrl === OLD_API) s.apiUrl = ""; return { ...d, ...s, providers: Object.fromEntries(PROVIDERS.map((x) => [x.id, { ...d.providers[x.id], ...(s.providers?.[x.id] || {}) }])) }; };
const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", "venv", ".venv", "__pycache__", ".next", ".cache", "coverage", ".idea", ".vscode"]);
const BIN_EXT = /\.(png|jpe?g|gif|webp|bmp|ico|pdf|zip|gz|tgz|tar|7z|rar|exe|dll|so|dylib|bin|mp3|wav|mp4|mov|avi|mkv|woff2?|ttf|otf|eot|pyc|class|jar|o|a|db|sqlite|psd|docx?|xlsx?|pptx?)$/i;
const SECRET = /(^|\/)(\.env(\..*)?|[^/]*\.(pem|key|p12|pfx)|id_rsa[^/]*|\.npmrc)$/i;
const MAX_FILE = 150000, MAX_FILES = 40, MAX_SEND = 300000, MAX_HISTORY_FILES = 400000;
const fmtSize = (n) => (n < 1024 ? `${n} B` : `${Math.round(n / 1024)} KB`);
const readAll = (reader) => new Promise((res, rej) => { const all = []; const next = () => reader.readEntries((b) => (b.length ? (all.push(...b), next()) : res(all)), rej); next(); });
async function walk(entry, path, out, cap) {
  if (out.length >= cap) return;
  if (entry.isFile) { const file = await new Promise((r, j) => entry.file(r, j)); out.push({ file, path: path + entry.name }); }
  else if (entry.isDirectory && !SKIP_DIRS.has(entry.name)) for (const e of await readAll(entry.createReader())) await walk(e, `${path}${entry.name}/`, out, cap);
}
const toApi = (msgs, store = {}) => {
  let budget = MAX_HISTORY_FILES, imgBudget = 3; const out = [];
  for (let i = msgs.length - 1; i >= 0; i--) {
    const m = msgs[i]; let c = m.content, images;
    if (m.files?.length) {
      const size = m.files.reduce((n, f) => n + f.text.length, 0);
      if (size <= budget) { budget -= size; c += "\n\n[Attached files]\n" + m.files.map((f) => `=== FILE: ${f.name} ===\n${f.text}\n=== END FILE ===`).join("\n\n"); }
      else c += `\n\n[Attached: ${m.files.map((f) => f.name).join(", ")}. Content left out to save space.]`;
    }
    if (m.images?.length) {
      const have = m.images.filter((x) => store[x.id]);
      if (have.length && imgBudget > 0) { imgBudget--; images = have.map((x) => { const [h, d] = store[x.id].split(","); return { mime: h.slice(5, h.indexOf(";")), data: d }; }); }
      else c += `\n\n[Earlier image: ${m.images.map((x) => x.name).join(", ")}. Not available any more.]`;
    }
    out.unshift({ role: m.role, content: c, ...(images && { images }) });
  }
  return out;
};
const MAX_IMGS = 6, MAX_IMG_BYTES = 15 * 1024 * 1024;
const isImg = (f, path) => f.type?.startsWith("image/") || /\.(png|jpe?g|gif|webp|bmp)$/i.test(path);
const hue = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
const extOf = (n) => (n.includes(".") ? n.split(".").pop().slice(0, 4).toUpperCase() : "TXT");
function Badge({ name }) { const e = extOf(name); return <span className="fbadge" style={{ "--h": hue(e) }}>{e}</span>; }
const ICONS = {
  plus: <path d="M12 5v14M5 12h14" />,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  image: <><rect x="3" y="4" width="18" height="16" rx="3" /><circle cx="9" cy="10" r="1.7" /><path d="M4 18l5-5 4 4 3-3 4 4" /></>,
  file: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /></>,
  folder: <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />,
  upload: <><path d="M12 16V4M7 9l5-5 5 5" /><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" /></>,
};
function Icon({ n, size = 20 }) { return <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[n]}</svg>; }
async function shrink(file) {
  const bmp = await createImageBitmap(file);
  const draw = (max, q) => {
    const sc = Math.min(1, max / Math.max(bmp.width, bmp.height)), cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(bmp.width * sc)); cv.height = Math.max(1, Math.round(bmp.height * sc));
    const ctx = cv.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cv.width, cv.height); ctx.drawImage(bmp, 0, 0, cv.width, cv.height);
    return cv.toDataURL("image/jpeg", q);
  };
  const out = { dataUrl: draw(1568, 0.85), thumb: draw(240, 0.7) };
  bmp.close?.();
  return out;
}
const newChat = () => ({ id: uid(), title: "New chat", ts: Date.now(), messages: [] });
const bucket = (ts = 0) => { const t = new Date().setHours(0, 0, 0, 0); return ts >= t ? "Today" : ts >= t - 6 * 864e5 ? "Last 7 days" : "Older"; };

export default function Chat({ user, theme, toggleTheme, onLogout }) {
  const p = `u:${user.email}:`;
  const [chats, setChats] = useState(() => read(p + "chats", [newChat()]));
  const [activeId, setActiveId] = useState(() => read(p + "active", null));
  const [settings, setSettings] = useState(() => loadSettings(p));
  const [kb, setKb] = useState(() => read(p + "kb", []));
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const [panel, setPanel] = useState(null);
  const [tab, setTab] = useState("claude");
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState(null);
  const [lastUsed, setLastUsed] = useState("Auto");
  const [choice, setChoice] = useState(() => read(p + "pick", "auto"));
  const [tests, setTests] = useState({});
  const [files, setFiles] = useState([]);
  const [note, setNote] = useState("");
  const [drag, setDrag] = useState(false);
  const [attach, setAttach] = useState(false);
  const [warn, setWarn] = useState(false);
  const [images, setImages] = useState([]);
  const [lightbox, setLightbox] = useState(null);
  const imgStore = useRef({});
  const fileRef = useRef(null), dirRef = useRef(null), imgRef = useRef(null);
  const endRef = useRef(null), taRef = useRef(null);
  const chat = chats.find((c) => c.id === activeId) || chats[0];

  useEffect(() => { setWarn(![write(p + "chats", chats), write(p + "active", chat.id), write(p + "settings", settings), write(p + "kb", kb)].every(Boolean)); }, [chats, chat.id, settings, kb]);
  useEffect(() => { write(p + "pick", choice); }, [choice]);
  useEffect(() => { navigator.storage?.persist?.(); }, []);
  useEffect(() => { if (!lightbox) return; const h = (e) => e.key === "Escape" && setLightbox(null); window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [lightbox]);
  useEffect(() => { if (!attach) return; const h = () => setAttach(false); window.addEventListener("click", h); return () => window.removeEventListener("click", h); }, [attach]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [chat.messages.length, busy]);
  useEffect(() => { const t = taRef.current; if (t) { t.style.height = "auto"; t.style.height = Math.min(t.scrollHeight, 200) + "px"; } }, [input]);

  const groups = useMemo(() => {
    const g = {};
    chats.filter((c) => c.title.toLowerCase().includes(q.toLowerCase())).forEach((c) => (g[bucket(c.ts)] ||= []).push(c));
    return ["Today", "Last 7 days", "Older"].filter((k) => g[k]).map((k) => [k, g[k]]);
  }, [chats, q]);
  const slots = useMemo(() => PROVIDERS.flatMap((pv) => { const c = settings.providers[pv.id]; return !c.on ? [] : c.keys.map((k, i) => ({ k, i })).filter((x) => x.k.trim()).map((x) => ({ provider: pv.id, key: x.k.trim(), model: c.model.trim(), base_url: c.baseUrl.trim() || (pv.url || ""), label: `${pv.name} · key ${x.i + 1}` })); }), [settings]);

  const okModel = (m) => m && !/^(AIza|sk-|ghp_|github_pat_|gsk_)/.test(m) && /^[A-Za-z0-9._:/-]+$/.test(m);
  const choices = useMemo(() => PROVIDERS.filter((pv) => slots.some((s) => s.provider === pv.id)).map((pv) => { const m = settings.providers[pv.id].model.trim(); return { id: pv.id, label: `${pv.name} · ${okModel(m) ? m : pv.model}` }; }), [slots, settings]);
  const ordered = useMemo(() => (choice === "auto" || choice === "local" ? slots : [...slots.filter((s) => s.provider === choice), ...slots.filter((s) => s.provider !== choice)]), [slots, choice]);

  const push = (msg) => setChats((cs) => cs.map((c) => c.id !== chat.id ? c : { ...c, title: c.title === "New chat" && msg.role === "user" && !msg.cmd ? msg.content.slice(0, 34) : c.title, messages: [...c.messages, msg] }));
  const startChat = () => { const c = newChat(); setChats([c, ...chats]); setActiveId(c.id); setMenu(false); };
  const removeChat = (id) => {
    if (!window.confirm("Delete this conversation?")) return;
    const rest = chats.filter((c) => c.id !== id);
    if (!rest.length) { const c = newChat(); setChats([c]); setActiveId(c.id); } else { setChats(rest); setActiveId(rest[0].id); }
  };
  const rename = (id, title) => { setChats(chats.map((c) => c.id === id ? { ...c, title: title.trim() || c.title } : c)); setEdit(null); };
  const clearChat = () => window.confirm("Clear all messages in this chat?") && setChats(chats.map((c) => c.id === chat.id ? { ...c, messages: [], title: "New chat" } : c));

  function runCommand(text) {
    const [cmd, ...rest] = text.split(" "), arg = rest.join(" ").trim();
    const reply = (content) => push({ role: "assistant", content, cmd: true });
    const need = () => reply(`Add text after ${cmd}.`);
    if (cmd === "/help") reply(HELP);
    else if (cmd === "/learn" || cmd === "/remember") {
      if (!arg) return need();
      setKb([{ id: uid(), kind: cmd === "/learn" ? "learned" : "remembered", text: arg, date: new Date().toLocaleDateString() }, ...kb]);
      reply("Saved. Every AI will see this from now on.");
    } else if (cmd === "/project") {
      if (!arg) return need();
      setSettings({ ...settings, project: arg }); reply("Project brief updated. All AIs read it before every answer.");
    } else if (cmd === "/knowledge") reply(kb.length ? kb.map((k, i) => `${i + 1}. [${k.kind}] ${k.text}`).join("\n") : "Nothing saved yet.");
    else if (cmd === "/recall") {
      const hits = kb.filter((k) => k.text.toLowerCase().includes(arg.toLowerCase()));
      reply(arg ? (hits.length ? hits.map((k) => `• ${k.text}`).join("\n") : `Nothing saved about "${arg}".`) : "Add a word. Example: /recall networking");
    } else if (cmd === "/export") {
      const url = URL.createObjectURL(new Blob([JSON.stringify(kb, null, 2)], { type: "application/json" }));
      Object.assign(document.createElement("a"), { href: url, download: "neuron-knowledge.json" }).click(); reply("Exported neuron-knowledge.json.");
    } else reply(`Unknown command ${cmd}. Type /help.`);
  }

  async function addFiles(items) {
    const skipped = [], added = [], addedImgs = [];
    let total = files.reduce((n, f) => n + f.text.length, 0), count = files.length, imgCount = images.length;
    for (const { file, path } of items) {
      if (path.split("/").some((s) => SKIP_DIRS.has(s))) continue;
      if (isImg(file, path)) {
        if (path.includes("/")) continue;
        if (file.size > MAX_IMG_BYTES) { skipped.push(`${path} (image over 15 MB)`); continue; }
        if (imgCount >= MAX_IMGS) { skipped.push(`${path} (max ${MAX_IMGS} images)`); continue; }
        try { const im = await shrink(file); addedImgs.push({ id: uid(), name: path, size: file.size, ...im }); imgCount++; }
        catch { skipped.push(`${path} (this image format cannot be opened)`); }
        continue;
      }
      if (SECRET.test(path)) { skipped.push(`${path} (secret file)`); continue; }
      if (BIN_EXT.test(path)) { skipped.push(`${path} (not a text file)`); continue; }
      if (file.size > MAX_FILE) { skipped.push(`${path} (over ${fmtSize(MAX_FILE)})`); continue; }
      if (count >= MAX_FILES) { skipped.push(`${path} (max ${MAX_FILES} files)`); continue; }
      let text; try { text = await file.text(); } catch { skipped.push(`${path} (unreadable)`); continue; }
      if (text.includes("\u0000")) { skipped.push(`${path} (binary)`); continue; }
      if (total + text.length > MAX_SEND) { skipped.push(`${path} (size limit)`); continue; }
      total += text.length; count++; added.push({ id: uid(), name: path, size: file.size, text });
    }
    if (added.length) setFiles((f) => [...f, ...added]);
    if (addedImgs.length) setImages((x) => [...x, ...addedImgs]);
    setNote(skipped.length ? `Skipped ${skipped.length}: ${skipped.slice(0, 4).join(", ")}${skipped.length > 4 ? ` and ${skipped.length - 4} more` : ""}` : "");
  }
  const pick = (e) => { const list = [...e.target.files].map((f) => ({ file: f, path: f.webkitRelativePath || f.name })); e.target.value = ""; addFiles(list); };
  async function onDrop(e) {
    e.preventDefault(); setDrag(false);
    const entries = [...(e.dataTransfer.items || [])].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
    const fallback = [...e.dataTransfer.files].map((f) => ({ file: f, path: f.name }));
    const out = [];
    if (entries.length) for (const en of entries) await walk(en, "", out, 300); else out.push(...fallback);
    addFiles(out);
  }
  async function send(override) {
    const text = (override ?? input).trim();
    if ((!text && !files.length && !images.length) || busy) return;
    setInput("");
    if (text.startsWith("/")) { push({ role: "user", content: text, cmd: true }); return runCommand(text); }
    const attached = files, pics = images;
    const content = text || (pics.length && !attached.length ? "Please look at the attached image." : "Please look at the attachments.");
    pics.forEach((x) => { imgStore.current[x.id] = x.dataUrl; });
    setFiles([]); setImages([]); setNote("");
    push({ role: "user", content, ...(attached.length && { files: attached }), ...(pics.length && { images: pics.map(({ id, name, thumb }) => ({ id, name, thumb })) }) }); setBusy(true);
    const history = toApi([...chat.messages.filter((m) => !m.cmd && !m.error), { role: "user", content, files: attached, images: pics }].slice(-30), imgStore.current);
    while (history.length && history[0].role !== "user") history.shift();
    try {
      const res = await fetch(`${settings.apiUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(settings.apiKey && { "X-API-Key": settings.apiKey }) },
        body: JSON.stringify({ messages: history, knowledge: kb.map((k) => k.text), project: settings.project, slots: ordered, use_local: settings.useLocal, prefer_local: choice === "local" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || res.status);
      setLastUsed(data.used); push({ role: "assistant", content: data.reply, used: data.used, failed: data.failed, notice: data.notice });
    } catch (e) {
      const down = e instanceof TypeError;
      push({ role: "assistant", error: true, content: down ? backendHelp(settings.apiUrl) : `Could not get an answer. ${e.message}` });
    } finally { setBusy(false); }
  }
  const onKey = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } };
  const hints = input.startsWith("/") && !input.includes(" ") ? CMDS.filter(([c]) => c.startsWith(input)) : [];
  const setProv = (id, patch) => setSettings({ ...settings, providers: { ...settings.providers, [id]: { ...settings.providers[id], ...patch } } });
const setKey = (id, i, v) => { setProv(id, { keys: settings.providers[id].keys.map((k, j) => j === i ? v : k) }); setTests((t) => { const n = { ...t }; delete n[`${id}:${i}`]; return n; }); };
  const hdr = () => ({ "Content-Type": "application/json", ...(settings.apiKey && { "X-API-Key": settings.apiKey }) });
  async function testKey(id, i) {
    const pv = PROVIDERS.find((x) => x.id === id), c = settings.providers[id], key = c.keys[i].trim(), k = `${id}:${i}`;
    if (!key) return;
    setTests((t) => ({ ...t, [k]: { state: "busy" } }));
    try {
      const res = await fetch(`${settings.apiUrl}/api/test`, { method: "POST", headers: hdr(), body: JSON.stringify({ provider: id, key, model: c.model.trim(), base_url: c.baseUrl.trim() || (pv.url || ""), label: `${pv.name} · key ${i + 1}` }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.detail || res.status);
      setTests((t) => ({ ...t, [k]: { state: d.status, msg: d.message } }));
    } catch (e) {
      setTests((t) => ({ ...t, [k]: { state: "error", msg: e instanceof TypeError ? backendHelp(settings.apiUrl) : e.message } }));
    }
  }
  const testAll = (id) => settings.providers[id].keys.forEach((k, i) => k.trim() && testKey(id, i));
  const provStatus = (id) => {
    const c = settings.providers[id], res = c.keys.map((k, i) => k.trim() && tests[`${id}:${i}`]?.state).filter((x) => x && x !== "busy");
    if (!c.keys.some((k) => k.trim())) return "none";
    if (res.includes("ok")) return "ok";
    return res[0] || "untested";
  };
  const backup = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ kb, project: settings.project }, null, 2)], { type: "application/json" }));
    Object.assign(document.createElement("a"), { href: url, download: "neuron-knowledge.json" }).click();
  };
  const restore = async (e) => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    try {
      const d = JSON.parse(await f.text()), items = Array.isArray(d) ? d : d.kb;
      if (!Array.isArray(items)) throw new Error("bad");
      const have = new Set(kb.map((k) => k.text));
      const add = items.filter((k) => k && typeof k.text === "string" && k.text.trim() && !have.has(k.text)).map((k) => ({ id: uid(), kind: k.kind || "learned", text: k.text.slice(0, 2000), date: k.date || new Date().toLocaleDateString() }));
      setKb([...add, ...kb]); window.alert(`Restored ${add.length} item${add.length === 1 ? "" : "s"}.`);
    } catch { window.alert("This file is not a NEURON knowledge backup."); }
  };
  const cur = PROVIDERS.find((x) => x.id === tab), cfg = settings.providers[tab];

  return (
    <div className="app nx">
      {menu && <div className="scrim" onClick={() => setMenu(false)} />}
      <aside className={`side ${menu ? "open" : ""}`}>
        <div className="brand"><Logo /><span>NEURON AI</span></div>
        <button className="primary newbtn" onClick={startChat}>＋ New chat</button>
        <input className="search" placeholder="Search chats…" value={q} onChange={(e) => setQ(e.target.value)} />
        <nav className="history">
          {groups.map(([name, list]) => (
            <div key={name} className="grp"><div className="grp-t">{name}</div>
              {list.map((c) => (
                <div key={c.id} className={`item ${c.id === chat.id ? "on" : ""}`} onClick={() => { setActiveId(c.id); setMenu(false); }} onDoubleClick={() => setEdit(c.id)}>
                  <i className="dot" />
                  {edit === c.id ? <input autoFocus defaultValue={c.title} onClick={(e) => e.stopPropagation()} onBlur={(e) => rename(c.id, e.target.value)} onKeyDown={(e) => e.key === "Enter" && rename(c.id, e.target.value)} />
                    : <span>{c.title}</span>}
                  <div className="acts">
                    <button aria-label="Rename" onClick={(e) => { e.stopPropagation(); setEdit(c.id); }}>✎</button>
                    <button aria-label="Delete chat" onClick={(e) => { e.stopPropagation(); removeChat(c.id); }}>×</button>
                  </div>
                </div>))}
            </div>))}
          {!groups.length && <p className="muted pad">No chats found.</p>}
        </nav>
        <div className="foot">
          <button className="ghost left" onClick={() => setPanel("kb")}>🧠 Knowledge ({kb.length})</button>
          <button className="ghost left" onClick={() => setPanel("settings")}>⚙ Settings &amp; API keys</button>
          <div className="me"><span className="avatar">{user.name[0].toUpperCase()}</span><div><b>{user.name}</b><small>{user.email}</small></div><button className="ghost" onClick={onLogout}>Log out</button></div>
        </div>
      </aside>

      <main className={`main ${drag ? "drag" : ""}`} onDragOver={(e) => { if (e.dataTransfer.types?.includes("Files")) { e.preventDefault(); setDrag(true); } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDrag(false); }} onDrop={onDrop}>
        {drag && <div className="dropzone"><div><span className="dzicon"><Icon n="upload" size={30} /></span><b>Drop to attach</b><small>Images, code files or a whole folder</small></div></div>}
        <header className="top">
          <button className="ghost burger" onClick={() => setMenu(!menu)} aria-label="Menu">☰</button>
          <label className="picker"><i className="live" />
            <select value={choice} onChange={(e) => setChoice(e.target.value)} aria-label="Choose AI model">
              <option value="auto">Auto (first available)</option>
              {choices.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              {settings.useLocal && <option value="local">Nouron V1 (local)</option>}
            </select></label>
          <span className="keys">{lastUsed !== "Auto" && `answered by ${lastUsed} · `}{slots.length} key{slots.length === 1 ? "" : "s"} ready</span>
          <span className="sp" />
          <button className="ghost" onClick={toggleTheme}>{theme === "dark" ? "Light" : "Dark"}</button>
          <button className="ghost" onClick={clearChat}>Clear</button>
        </header>
        {warn && <div className="note warn" role="alert">Browser storage is full, so new chats may not be saved. Delete old chats or remove large files.</div>}
        <div className="aurora" aria-hidden="true"><b /><b /><b /></div>

        <section className="feed">
          {chat.messages.length === 0 ? (
            <div className="empty"><div className="halo"><Logo size={54} /></div>
              <h1>Hello, {user.name.split(" ")[0]}.<br />What are we building today?</h1>
              <div className="ideas">{IDEAS.map((s) => <button key={s} onClick={() => setInput(s)}>{s}</button>)}</div>
            </div>
          ) : chat.messages.map((m, i) => (
            <div key={i} className={`msg ${m.role} ${m.error ? "err" : ""}`}>
              {m.role === "assistant" && <span className="bot"><Logo size={22} /></span>}
              <div className="col">
                {m.images?.length > 0 && <div className="pics">{m.images.map((x) => <button key={x.id} className="pic" aria-label={`View ${x.name}`} onClick={() => setLightbox(imgStore.current[x.id] || x.thumb)}><img src={x.thumb} alt={x.name} /></button>)}</div>}
                {m.files?.length > 0 && <div className="fcards">{m.files.map((f) => <div className="fcard" key={f.id} title={f.name}><Badge name={f.name} /><div><b>{f.name.split("/").pop()}</b><small>{f.name.includes("/") ? `${f.name.split("/").slice(0, -1).join("/")} · ` : ""}{fmtSize(f.size)}</small></div></div>)}</div>}
                <div className="bubble"><Rich text={m.content} /></div>
                {m.role === "assistant" && !m.cmd && !m.error && (
                  <div className="meta">
                    {m.used && <span className="chip">via {m.used}</span>}
                    {m.notice && <span className="chip warn">ℹ {m.notice}</span>}
                    {m.failed?.length > 0 && <span className="chip warn">↪ switched after {m.failed.join(", ")}</span>}
                    <button onClick={() => navigator.clipboard.writeText(m.content)}>Copy</button>
                  </div>)}
              </div>
            </div>))}
          {busy && <div className="msg assistant"><span className="bot"><Logo size={22} /></span><div className="bubble dots"><i /><i /><i /></div></div>}
          <div ref={endRef} />
        </section>

        <footer className="composer">
          {note && <div className="note">{note}<button aria-label="Dismiss" onClick={() => setNote("")}>×</button></div>}
          {hints.length > 0 && <div className="hints">{hints.map(([c, d]) => <button key={c} onClick={() => setInput(c + " ")}><b>{c}</b><span>{d}</span></button>)}</div>}
          {(images.length > 0 || files.length > 0) && <div className="tray">
            {images.map((x) => <div className="tpic" key={x.id} title={x.name}><img src={x.thumb} alt={x.name} /><button aria-label={`Remove ${x.name}`} onClick={() => setImages(images.filter((y) => y.id !== x.id))}><Icon n="x" size={14} /></button></div>)}
            {files.map((f) => <div className="fcard" key={f.id} title={f.name}><Badge name={f.name} /><div><b>{f.name.split("/").pop()}</b><small>{f.name.includes("/") ? `${f.name.split("/").slice(0, -1).join("/")} · ` : ""}{fmtSize(f.size)}</small></div><button className="fx" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((x) => x.id !== f.id))}><Icon n="x" size={14} /></button></div>)}
          </div>}
          <div className="box glow">
            <div className="attachwrap">
              <button className="attach" aria-label="Attach" aria-expanded={attach} onClick={(e) => { e.stopPropagation(); setAttach(!attach); }}><Icon n="plus" size={22} /></button>
              {attach && <div className="amenu" onClick={(e) => e.stopPropagation()}>
                <button onClick={() => { setAttach(false); imgRef.current?.click(); }}><span className="mi" style={{ "--h": 265 }}><Icon n="image" /></span><span><b>Images</b><small>JPG, PNG, WebP, GIF</small></span></button>
                <button onClick={() => { setAttach(false); fileRef.current?.click(); }}><span className="mi" style={{ "--h": 190 }}><Icon n="file" /></span><span><b>Files</b><small>Code, text, JSON, CSV</small></span></button>
                <button onClick={() => { setAttach(false); dirRef.current?.click(); }}><span className="mi" style={{ "--h": 35 }}><Icon n="folder" /></span><span><b>Folder</b><small>A whole project</small></span></button>
              </div>}
            </div>
            <textarea ref={taRef} rows={1} value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={onKey} onPaste={(e) => { const fl = [...e.clipboardData.files]; if (fl.length) { e.preventDefault(); addFiles(fl.map((f) => ({ file: f, path: f.name }))); } }} placeholder="Message NEURON, or type / for commands" />
            <button className="send" onClick={() => send()} disabled={busy || (!input.trim() && !files.length && !images.length)} aria-label="Send">↑</button>
          </div>
          <input ref={imgRef} className="vh" type="file" accept="image/*" multiple onChange={pick} />
          <input ref={fileRef} className="vh" type="file" multiple onChange={pick} />
          <input ref={dirRef} className="vh" type="file" webkitdirectory="" directory="" multiple onChange={pick} />
          <small>Enter to send · Shift+Enter for a new line · If one key hits its limit, the next one continues the chat.</small>
        </footer>
      </main>

      {lightbox && <div className="lightbox" role="dialog" aria-label="Image preview" onClick={() => setLightbox(null)}><img src={lightbox} alt="Attached" /><button aria-label="Close" onClick={() => setLightbox(null)}><Icon n="x" size={22} /></button></div>}

      {panel && (
        <div className="overlay" onClick={() => setPanel(null)}>
          <div className="modal wide" onClick={(e) => e.stopPropagation()}>
            {panel === "settings" ? (<>
              <h2>Settings</h2>
              <div className="tabs">
                {PROVIDERS.map((x) => <button key={x.id} className={tab === x.id ? "on" : ""} onClick={() => setTab(x.id)}><i className={`sdot ${provStatus(x.id)}`} />{x.name}<em>{settings.providers[x.id].keys.filter((k) => k.trim()).length}</em></button>)}
                <button className={tab === "project" ? "on" : ""} onClick={() => setTab("project")}>Project</button>
                <button className={tab === "conn" ? "on" : ""} onClick={() => setTab("conn")}>Connection</button>
              </div>
              {cur && (<div className="pane">
                <div className="pcard">
                  <div className="phead"><div><b>{cur.name}</b><small>{cur.hint}</small></div><span className={`status ${provStatus(cur.id)}`}><i />{SLABEL[provStatus(cur.id)]}</span></div>
                  <div className="pbtns">
                    <a className="ghost linkbtn" href={cur.link} target="_blank" rel="noreferrer">Get key ↗</a>
                    <button className="ghost" onClick={() => testAll(cur.id)} disabled={!cfg.keys.some((k) => k.trim())}>Test all keys</button>
                  </div>
                </div>
                <label className="row"><input type="checkbox" checked={cfg.on} onChange={(e) => setProv(tab, { on: e.target.checked })} /> Use {cur.name} (keys are tried top to bottom)</label>
                <label>Model <input placeholder={cur.model} value={cfg.model} onChange={(e) => setProv(tab, { model: e.target.value })} /><small className="muted">Leave empty to use the default. A wrong name is replaced by the default automatically.</small></label>
                {cur.id !== "claude" && cur.id !== "gemini" && <label>Base URL (optional) <input placeholder={cur.url || "default"} value={cfg.baseUrl} onChange={(e) => setProv(tab, { baseUrl: e.target.value })} /></label>}
                {cfg.keys.map((k, i) => { const t = tests[`${tab}:${i}`]; return (
                  <div className="keyrow" key={i}>
                    <label>API key {i + 1}<input type="password" autoComplete="off" value={k} onChange={(e) => setKey(tab, i, e.target.value)} /></label>
                    <button className="ghost" disabled={!k.trim() || t?.state === "busy"} onClick={() => testKey(tab, i)}>{t?.state === "busy" ? "Testing…" : "Test"}</button>
                    {t && t.state !== "busy" && <span className={`status ${t.state}`}><i />{SLABEL[t.state]}{t.msg && (t.state !== "ok" || t.msg !== "Key works") ? <small className="tmsg"> {t.msg}</small> : null}</span>}
                  </div>); })}
              </div>)}
              {tab === "project" && <div className="pane"><label>Project brief<textarea rows={9} placeholder="What is your project? Stack, goals, rules, current task… Every AI reads this before every answer, so a new key never starts from zero." value={settings.project} onChange={(e) => setSettings({ ...settings, project: e.target.value })} /></label></div>}
              {tab === "conn" && <div className="pane">
                <label>Backend URL<input value={settings.apiUrl} placeholder="Empty = this site" onChange={(e) => setSettings({ ...settings, apiUrl: e.target.value.trim().replace(/\/+$/, "") })} /></label>
                <label>Backend API key (optional)<input type="password" value={settings.apiKey} onChange={(e) => setSettings({ ...settings, apiKey: e.target.value })} /></label>
                <label className="row"><input type="checkbox" checked={settings.useLocal} onChange={(e) => setSettings({ ...settings, useLocal: e.target.checked })} /> Fall back to local Ollama when every key fails (only when the backend runs on your computer)</label>
              </div>}
              <p className="muted">Keys are stored in this browser and sent only to your NEURON backend, which passes them to the provider you chose.</p>
              <button className="primary" onClick={() => setPanel(null)}>Done</button>
            </>) : (<>
              <h2>Knowledge and memory</h2>
              <p className="muted">Saved automatically in this browser, even after you log out. Download a backup to keep a copy or move to another device.</p>
              {kb.length === 0 && <p className="muted">Nothing saved yet. Use /learn or /remember.</p>}
              <ul className="kb">{kb.map((k) => (
                <li key={k.id}><div><b>{k.kind}</b> <span className="muted">{k.date}</span><p>{k.text}</p></div>
                  <button className="ghost" onClick={() => window.confirm("Delete this item?") && setKb(kb.filter((x) => x.id !== k.id))}>Delete</button></li>))}</ul>
              <div className="pbtns">
                <button className="ghost" onClick={backup} disabled={!kb.length}>Download backup</button>
                <label className="ghost linkbtn" style={{ cursor: "pointer" }}>Restore backup<input className="vh" type="file" accept="application/json,.json" onChange={restore} /></label>
                <button className="ghost" onClick={() => setPanel(null)}>Close</button>
              </div>
            </>)}
          </div>
        </div>)}
    </div>
  );
}

import { devTokens, DEV_FONT_MONO, DEV_FONT_SANS } from "./devtheme";
import type { OverlayError } from "./errors";

// The error overlay sits on top of the page that was already rendered, like the
// one in Next.js. It lives in a shadow root, so the app's CSS cannot touch it.
// Errors reach it three ways: embedded in the HTML of a failed page load,
// pushed over Vite's HMR socket (navigation and loader failures), and caught in
// the browser (window errors, unhandled rejections, React error boundaries).

export const OVERLAY_MODULE = "virtual:kiln-overlay";
export const OVERLAY_ERROR_EVENT = "kiln:error";
export const OVERLAY_CLEAR_EVENT = "kiln:error-clear";
export const OVERLAY_DATA_ID = "__kiln_error";

const OVERLAY_CSS = `
${devTokens(":host")}
:host { all: initial; position: fixed; inset: 0; z-index: 2147483647; pointer-events: none; font: 15px/1.55 ${DEV_FONT_SANS}; color: var(--text); }
*, *::before, *::after { box-sizing: border-box; }
.dialog:focus { outline: none; }
button { font: inherit; color: inherit; }
:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; border-radius: 4px; }
.mono { font-family: ${DEV_FONT_MONO}; }

.backdrop { position: fixed; inset: 0; pointer-events: auto; background: rgba(8, 7, 6, 0.62); animation: fade 140ms var(--ease); }
.dialog { position: fixed; pointer-events: auto; left: 50%; top: max(var(--s5), 6vh); transform: translateX(-50%);
  width: min(920px, calc(100vw - 2 * var(--s4))); max-height: calc(100vh - max(var(--s5), 6vh) - var(--s5));
  display: flex; flex-direction: column; background: var(--bg); border: 1px solid var(--rule); border-top: 3px solid var(--ember);
  border-radius: var(--r-md); box-shadow: 0 24px 80px rgba(0, 0, 0, 0.45); animation: rise 180ms var(--ease); }
.bar { display: flex; align-items: center; gap: var(--s3); padding: var(--s3) var(--s4); border-bottom: 1px solid var(--rule); }
.brand { display: inline-flex; align-items: center; gap: var(--s2); font-weight: 650; letter-spacing: -0.01em; }
.mark { color: var(--ember); }
.kind { font: 600 11px/1 ${DEV_FONT_MONO}; letter-spacing: 0.09em; text-transform: uppercase; color: var(--ember-text); }
.pager { display: inline-flex; align-items: center; gap: var(--s1); margin-left: var(--s2); color: var(--muted); font: 12px/1 ${DEV_FONT_MONO}; }
.spacer { flex: 1; }
.icon { width: 32px; height: 32px; display: inline-grid; place-items: center; background: transparent; border: 1px solid transparent; border-radius: var(--r-sm); cursor: pointer; color: var(--muted); }
.icon:hover:not(:disabled) { color: var(--text); border-color: var(--rule); background: var(--surface); }
.icon:disabled { opacity: 0.35; cursor: default; }
.scroll { overflow: auto; padding: var(--s5) var(--s5) var(--s6); }
.scroll h1 { margin: 0 0 var(--s2); font-size: clamp(20px, 3.4vw, 28px); line-height: 1.2; letter-spacing: -0.02em; font-weight: 650; overflow-wrap: anywhere; text-wrap: balance; }
.req { margin: 0 0 var(--s3); color: var(--muted); font: 12.5px/1.4 ${DEV_FONT_MONO}; overflow-wrap: anywhere; }
.req b { color: var(--text); font-weight: 600; }
.at { font: 13px/1.4 ${DEV_FONT_MONO}; color: var(--muted); text-decoration: none; border-bottom: 1px solid var(--rule); overflow-wrap: anywhere; }
.at:hover { color: var(--text); border-color: var(--faint); }
h2 { display: flex; align-items: baseline; gap: var(--s2); margin: var(--s6) 0 var(--s3); font-size: 13px; font-weight: 600; }
h2 .n { font: 500 12px/1 ${DEV_FONT_MONO}; color: var(--muted); }

figure { margin: var(--s5) 0 0; border: 1px solid var(--rule); border-radius: var(--r-md); background: var(--surface); overflow: hidden; }
figcaption { display: flex; justify-content: space-between; gap: var(--s3); padding: var(--s2) var(--s4); border-bottom: 1px solid var(--rule); font: 12.5px/1.4 ${DEV_FONT_MONO}; color: var(--muted); }
figcaption a { color: var(--text); text-decoration: none; white-space: nowrap; }
figcaption a:hover { text-decoration: underline; text-underline-offset: 3px; }
.code { overflow-x: auto; padding: var(--s3) 0; font: 13px/1.75 ${DEV_FONT_MONO}; }
.ln { display: flex; min-width: max-content; padding-right: var(--s4); border-left: 3px solid transparent; white-space: pre; }
.num { width: 56px; padding-right: var(--s4); flex: none; text-align: right; color: var(--faint); user-select: none; }
.ln.hot { background: var(--ember-wash); border-left-color: var(--ember); }
.ln.hot .num { color: var(--ember-text); }
.ln.hot .txt { font-weight: 600; }
.ln.caret .txt { color: var(--ember-text); }

ol.steps { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--rule); }
.hint { padding: var(--s4) 0; border-bottom: 1px solid var(--rule-soft); }
.hint h3 { margin: 0 0 var(--s2); font-size: 15px; font-weight: 600; letter-spacing: -0.01em; }
.hint ul { margin: 0; padding: 0; list-style: none; }
.hint li { position: relative; padding-left: var(--s5); color: var(--muted); }
.hint li + li { margin-top: var(--s1); }
.hint li::before { content: "›"; position: absolute; left: var(--s2); color: var(--ember-text); font-family: ${DEV_FONT_MONO}; }

.wrap { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; font-size: 13px; }
th { text-align: left; font: 600 11px/1 ${DEV_FONT_MONO}; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); padding: 0 var(--s3) var(--s2) 0; border-bottom: 1px solid var(--rule); }
td { padding: 9px var(--s3) 9px 0; border-bottom: 1px solid var(--rule-soft); vertical-align: baseline; }
.idx { width: 40px; font: 12px ${DEV_FONT_MONO}; color: var(--faint); }
.fn { font: 13px ${DEV_FONT_MONO}; overflow-wrap: anywhere; }
.loc { font: 13px ${DEV_FONT_MONO}; overflow-wrap: anywhere; color: var(--muted); }
.loc a { color: inherit; text-decoration: none; }
.loc a:hover { color: var(--text); text-decoration: underline; text-underline-offset: 3px; }
tr.mine .fn { font-weight: 600; }
tr.mine .loc, tr.mine .loc a { color: var(--text); }
tr.other .fn { color: var(--muted); }
details { margin-top: var(--s4); }
summary { cursor: pointer; color: var(--muted); font-size: 13px; padding: var(--s2) 0; }
summary:hover { color: var(--text); }
.none { color: var(--muted); }

.foot { display: flex; align-items: center; gap: var(--s2); padding: var(--s3) var(--s4); border-top: 1px solid var(--rule); color: var(--muted); font-size: 13px; }
.foot .hintkey { margin-left: auto; }
kbd { font: 12px ${DEV_FONT_MONO}; padding: 1px 5px; border: 1px solid var(--rule); border-radius: var(--r-sm); }
.btn { padding: 8px 12px; background: transparent; border: 1px solid var(--rule); border-radius: var(--r-sm); font-weight: 500; font-size: 13px; line-height: 1; cursor: pointer; text-decoration: none; color: var(--text); }
.btn:hover { border-color: var(--faint); background: var(--surface); }

.pill { position: fixed; left: var(--s4); bottom: var(--s4); pointer-events: auto; display: inline-flex; align-items: center; gap: var(--s2);
  padding: 8px 12px 8px 10px; background: var(--bg); border: 1px solid var(--ember); border-radius: 999px; cursor: pointer;
  font: 600 12.5px/1 ${DEV_FONT_SANS}; box-shadow: 0 8px 28px rgba(0, 0, 0, 0.35); animation: rise 180ms var(--ease); }
.pill:hover { background: var(--surface); }
.pill .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--ember); }

@keyframes fade { from { opacity: 0; } }
@keyframes rise { from { opacity: 0; transform: translate(-50%, 8px); } }
.pill { animation-name: fade; }
@media (max-width: 640px) {
  .dialog { top: var(--s2); width: calc(100vw - var(--s4)); max-height: calc(100vh - var(--s4)); }
  .scroll { padding: var(--s4) var(--s4) var(--s5); }
  .foot .hintkey { display: none; }
}
@media (prefers-reduced-motion: reduce) { * { animation-duration: 0.01ms !important; } }
`;

// Runs in the browser, served by Vite as a virtual module so import.meta.hot exists.
// No backticks or dollar-brace sequences below: this text sits inside a template literal.
const OVERLAY_BODY = `
const MARK = '<svg class="mark" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M2 14V8.2a6 6 0 0 1 12 0V14h-3.2v-5a2.8 2.8 0 0 0-5.6 0v5z"/></svg>';
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour12: false });

let errors = [];
let index = 0;
let open = false;
let returnFocus = null;

const host = document.createElement("kiln-overlay");
const root = host.attachShadow({ mode: "open" });
root.innerHTML = '<style>' + CSS + '</style><div id="app"></div>';
const app = root.getElementById("app");

function mount() {
  if (!host.isConnected) document.documentElement.appendChild(host);
}

function stackRows(frames, mine, offset) {
  return '<div class="wrap"><table><thead><tr><th>#</th><th>Function</th><th>Location</th></tr></thead><tbody>' +
    frames.map((f, i) => {
      const loc = esc(f.file) + ":" + f.line + ":" + f.column;
      const link = f.editor ? '<a href="' + esc(f.editor) + '">' + loc + '</a>' : loc;
      return '<tr class="' + (mine ? "mine" : "other") + '"><td class="idx">' + String(offset + i + 1).padStart(2, "0") +
        '</td><td class="fn">' + esc(f.fn) + '</td><td class="loc">' + link + '</td></tr>';
    }).join("") + '</tbody></table></div>';
}

function sourceBlock(o) {
  if (!o || !o.code || !o.code.length) return "";
  const rows = o.code.map((l) => {
    const row = '<div class="ln' + (l.hot ? " hot" : "") + '"><span class="num">' + l.n + '</span><span class="txt">' + (esc(l.text) || " ") + '</span></div>';
    return l.hot ? row + '<div class="ln caret" aria-hidden="true"><span class="num"></span><span class="txt">' + " ".repeat(Math.max(0, o.column - 1)) + '^</span></div>' : row;
  }).join("");
  return '<figure><figcaption><span>' + esc(o.file) + '</span>' +
    (o.editor ? '<a href="' + esc(o.editor) + '">Open in editor \\u2192</a>' : "") +
    '</figcaption><div class="code" tabindex="0" role="region" aria-label="Source around the error">' + rows + '</div></figure>';
}

function render() {
  mount();
  if (errors.length === 0) { app.innerHTML = ""; return; }
  if (!open) {
    app.innerHTML = '<button class="pill" type="button" data-act="open"><span class="dot"></span>' +
      errors.length + (errors.length === 1 ? " error" : " errors") + '</button>';
    return;
  }
  const e = errors[index];
  const mineFrames = e.frames.filter((f) => f.app);
  const otherFrames = e.frames.filter((f) => !f.app);
  const pager = errors.length > 1
    ? '<span class="pager"><button class="icon" type="button" data-act="prev" aria-label="Previous error"' + (index === 0 ? " disabled" : "") + '>\\u2190</button>' +
      (index + 1) + ' of ' + errors.length +
      '<button class="icon" type="button" data-act="next" aria-label="Next error"' + (index === errors.length - 1 ? " disabled" : "") + '>\\u2192</button></span>'
    : "";
  app.innerHTML =
    '<div class="backdrop" data-act="close"></div>' +
    '<section class="dialog" role="dialog" aria-modal="true" aria-labelledby="k-title" tabindex="-1">' +
      '<header class="bar"><span class="brand">Kiln</span>' +
        '<span class="kind">' + (e.kind === "runtime" ? "Runtime error" : "Server error") + ' \\u00b7 ' + esc(e.name) + '</span>' + pager +
        '<span class="spacer"></span><button class="icon" type="button" data-act="close" aria-label="Close error overlay">\\u2715</button></header>' +
      '<div class="scroll">' +
        '<h1 id="k-title">' + esc(e.message) + '</h1>' +
        '<p class="req"><b>' + esc(e.method) + '</b> ' + esc(e.pathname) + ' \\u00b7 ' + clock(e.at) + '</p>' +
        (e.origin ? '<a class="at" href="' + esc(e.origin.editor || "#") + '">' + esc(e.origin.file) + ':' + e.origin.line + ':' + e.origin.column + '</a>' : "") +
        sourceBlock(e.origin) +
        (e.hints.length ? '<h2>What to try</h2><ol class="steps">' + e.hints.map((h) =>
          '<li class="hint"><h3>' + esc(h.title) + '</h3><ul>' + h.steps.map((s) => '<li>' + esc(s) + '</li>').join("") + '</ul></li>').join("") + '</ol>' : "") +
        '<h2>Call stack <span class="n">' + mineFrames.length + ' in your code</span></h2>' +
        (mineFrames.length ? stackRows(mineFrames, true, 0) : '<p class="none">No frames from your code.</p>') +
        (otherFrames.length ? '<details><summary>' + otherFrames.length + ' internal ' + (otherFrames.length === 1 ? "frame" : "frames") + '</summary>' + stackRows(otherFrames, false, mineFrames.length) + '</details>' : "") +
      '</div>' +
      '<footer class="foot"><button class="btn" type="button" data-act="copy">Copy stack</button>' +
        (e.origin && e.origin.editor ? '<a class="btn" href="' + esc(e.origin.editor) + '">Open in editor</a>' : "") +
        '<span class="hintkey">Save a file to reload \\u00b7 <kbd>Esc</kbd> closes</span></footer>' +
    '</section>';
  const dialog = app.querySelector(".dialog");
  if (dialog && !root.activeElement) dialog.focus();
}

function show(i) { index = Math.max(0, Math.min(errors.length - 1, i)); open = true; render(); }

function add(err) {
  if (errors.some((e) => e.id === err.id || (e.message === err.message && e.kind === err.kind && Math.abs(e.at - err.at) < 1500))) return;
  errors.push(err);
  if (errors.length > 20) errors.shift();
  if (!open) returnFocus = document.activeElement;
  show(errors.length - 1);
}

function clear() { errors = []; open = false; index = 0; render(); }

function closeDialog() {
  open = false; render();
  if (returnFocus && returnFocus.focus) { try { returnFocus.focus(); } catch (_) {} }
}

app.addEventListener("click", (ev) => {
  const el = ev.target.closest ? ev.target.closest("[data-act]") : null;
  if (!el) return;
  const act = el.getAttribute("data-act");
  if (act === "close") closeDialog();
  else if (act === "open") { returnFocus = null; show(errors.length - 1); }
  else if (act === "prev") show(index - 1);
  else if (act === "next") show(index + 1);
  else if (act === "copy") {
    const btn = el;
    const done = (t) => { btn.textContent = t; setTimeout(() => { btn.textContent = "Copy stack"; }, 1500); };
    if (!navigator.clipboard) return done("Clipboard unavailable");
    navigator.clipboard.writeText(errors[index].stack).then(() => done("Copied"), () => done("Copy failed"));
  }
});

document.addEventListener("keydown", (ev) => {
  if (!open || errors.length === 0) return;
  if (ev.key === "Escape") { ev.preventDefault(); closeDialog(); return; }
  if (ev.key !== "Tab") return;
  const dialog = app.querySelector(".dialog");
  if (!dialog) return;
  const items = Array.from(dialog.querySelectorAll("button:not([disabled]), a[href], [tabindex='0'], summary"));
  if (items.length === 0) return;
  const current = root.activeElement;
  const at = items.indexOf(current);
  const next = ev.shiftKey ? (at <= 0 ? items.length - 1 : at - 1) : (at === items.length - 1 ? 0 : at + 1);
  ev.preventDefault();
  items[next].focus();
}, true);

// ---- Errors caught in the browser ----

function parseStack(stack) {
  const frames = [];
  for (const raw of String(stack || "").split("\\n")) {
    const line = raw.trim();
    let m = line.match(/^at (?:(.+?) \\()?(.+?):(\\d+):(\\d+)\\)?$/);
    let fn, file, ln, col;
    if (m) { fn = m[1] || "<anonymous>"; file = m[2]; ln = m[3]; col = m[4]; }
    else if ((m = line.match(/^(.*?)@(.+?):(\\d+):(\\d+)$/))) { fn = m[1] || "<anonymous>"; file = m[2]; ln = m[3]; col = m[4]; }
    else continue;
    let shown = file;
    try { const u = new URL(file); shown = decodeURIComponent(u.pathname).replace(/^\\//, ""); } catch (_) {}
    frames.push({ fn, file: shown, line: Number(ln), column: Number(col), app: !/node_modules|^@(vite|id|fs)\\b|\\/@(vite|id)\\//.test(shown), editor: null });
  }
  return frames;
}

function fromBrowser(value, fallbackMessage) {
  const err = value instanceof Error ? value : null;
  const message = err ? err.message : (typeof value === "string" ? value : fallbackMessage || "Unknown error");
  return {
    id: "b" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    kind: "runtime",
    name: err ? err.name : "Error",
    message,
    method: "GET",
    pathname: location.pathname,
    forPath: location.pathname,
    at: Date.now(),
    stack: err && err.stack ? err.stack : message,
    origin: null,
    hints: [],
    frames: parseStack(err && err.stack),
  };
}

const ignorable = (msg) => !msg || msg === "Script error." || /ResizeObserver loop/.test(msg);

window.addEventListener("error", (ev) => {
  if (ev.target && ev.target !== window) return; // failed <img>/<script> loads are not JS errors
  if (ignorable(ev.message)) return;
  add(fromBrowser(ev.error || ev.message, ev.message));
});
window.addEventListener("unhandledrejection", (ev) => {
  const r = ev.reason;
  const msg = r instanceof Error ? r.message : String(r);
  if (ignorable(msg)) return;
  add(fromBrowser(r, msg));
});
// Kiln's ErrorBoundary reports here, because React swallows errors it catches.
window.addEventListener("kiln:render-error", (ev) => add(fromBrowser(ev.detail, "Render error")));

// ---- Errors from the server ----

const embedded = document.getElementById("${OVERLAY_DATA_ID}");
if (embedded) {
  try { add(JSON.parse(embedded.textContent)); } catch (_) {}
}

if (import.meta.hot) {
  import.meta.hot.on("${OVERLAY_ERROR_EVENT}", (payload) => { if (payload && payload.forPath === location.pathname) add(payload); });
  import.meta.hot.on("${OVERLAY_CLEAR_EVENT}", (p) => { if (!p || !p.forPath || p.forPath === location.pathname) clear(); });
  import.meta.hot.on("vite:afterUpdate", clear); // a hot update replaced the broken module
}
`;

export const OVERLAY_CLIENT = `const CSS = ${JSON.stringify(OVERLAY_CSS)};\n${OVERLAY_BODY}`;

const NO_TAGS = (s: string) => s.replace(/</g, "\\u003c");

// Adds the overlay script to a page, and the error itself when the request failed.
export function injectOverlay(html: string, error?: OverlayError): string {
  let out = html;
  if (!out.includes(`id="${OVERLAY_DATA_ID}"`) && error) {
    const data = `<script type="application/json" id="${OVERLAY_DATA_ID}">${NO_TAGS(JSON.stringify(error))}</script>`;
    out = /<\/body>/i.test(out) ? out.replace(/<\/body>/i, `${data}</body>`) : out + data;
  }
  if (!out.includes(OVERLAY_MODULE)) {
    const tag = `<script type="module" src="/@id/__x00__${OVERLAY_MODULE}"></script>`;
    out = /<\/body>/i.test(out) ? out.replace(/<\/body>/i, `${tag}</body>`) : out + tag;
  }
  return out;
}

// Stands in for the page when an error happens before any page has rendered.
export function blankPage(title: string): string {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(title)}</title>
<style>:root{color-scheme:light dark}html,body{margin:0;min-height:100%;background:Canvas;color:CanvasText}</style>
</head><body></body></html>`;
}

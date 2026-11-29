import { devTokens, DEV_FONT_MONO, DEV_FONT_SANS, kilnMark } from "./devtheme";
import type { OverlayError } from "./errors";
import type { Plugin } from "vite";

// The error overlay sits on top of whatever the page last rendered, like the one in
// Next.js. It lives in a shadow root, so app CSS cannot reach it. Errors arrive three ways:
//   1. embedded in the HTML of a page that failed to render (the page is blank underneath),
//   2. as a JSON payload from a failed loader request (the page underneath stays as it was),
//   3. caught in the browser: window errors, unhandled rejections, and ErrorBoundary.
// The overlay is development only. The dev server injects it; production never does.

export const OVERLAY_MODULE = "virtual:kiln-overlay";
export const OVERLAY_DATA_ID = "__kiln_error";
export const OVERLAY_EVENTS = {
  renderError: "kiln:render-error",
  serverError: "kiln:server-error",
} as const;

const OVERLAY_CSS = `
${devTokens(":host")}
:host { all: initial; position: fixed; inset: 0; z-index: 2147483647; pointer-events: none;
  font: 15px/1.55 ${DEV_FONT_SANS}; color: var(--text); }
*, *::before, *::after { box-sizing: border-box; }
button { font: inherit; color: inherit; }
:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; border-radius: var(--r-sm); }
.mono { font-family: ${DEV_FONT_MONO}; }
.mark { color: var(--ember); flex: none; display: block; }

.backdrop { position: fixed; inset: 0; pointer-events: auto; background: rgba(12, 12, 14, 0.66); animation: fade 140ms var(--ease); }
.dialog { position: fixed; pointer-events: auto; left: 50%; top: var(--s5); transform: translateX(-50%);
  width: min(960px, calc(100vw - 2 * var(--s4))); max-height: calc(100vh - 2 * var(--s5));
  display: flex; flex-direction: column; background: var(--bg); border: 1px solid var(--rule);
  border-radius: var(--r-md); box-shadow: 0 24px 80px rgba(0, 0, 0, 0.4); animation: rise 180ms var(--ease); }
.dialog:focus { outline: none; }

.bar { display: flex; align-items: center; gap: var(--s3); padding: var(--s3) var(--s5); border-bottom: 1px solid var(--rule); }
.brand { display: inline-flex; align-items: center; gap: var(--s2); font-weight: 650; letter-spacing: -0.01em; }
.kind { font: 600 11px/1 ${DEV_FONT_MONO}; letter-spacing: 0.09em; text-transform: uppercase; color: var(--muted); }
.spacer { flex: 1; }
.pager { display: inline-flex; align-items: center; gap: var(--s1); font: 12px/1 ${DEV_FONT_MONO}; color: var(--muted); }
.icon { min-width: 32px; height: 32px; display: inline-grid; place-items: center; padding: 0 var(--s2); background: transparent;
  border: 1px solid transparent; border-radius: var(--r-sm); cursor: pointer; color: var(--muted); }
.icon:hover:not(:disabled) { color: var(--text); border-color: var(--rule); background: var(--surface); }
.icon:disabled { opacity: 0.35; cursor: default; }

.scroll { overflow: auto; padding: var(--s5) var(--s5) var(--s6); overscroll-behavior: contain; }

.queue { list-style: none; margin: 0 0 var(--s5); padding: 0; border: 1px solid var(--rule); border-radius: var(--r-sm); }
.queue li + li { border-top: 1px solid var(--rule-soft); }
.queue button { width: 100%; display: grid; grid-template-columns: 28px 1fr auto; align-items: baseline; gap: var(--s2);
  padding: var(--s2) var(--s3); background: transparent; border: 0; text-align: left; cursor: pointer; color: var(--muted); font-size: 13px; }
.queue button:hover { background: var(--surface); color: var(--text); }
.queue button[aria-current="true"] { color: var(--text); background: var(--ember-wash); box-shadow: inset 2px 0 0 var(--ember); }
.queue .n { font: 12px ${DEV_FONT_MONO}; color: var(--faint); }
.queue .msg { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.queue .at { font: 12px ${DEV_FONT_MONO}; color: var(--faint); }

.name { margin: 0; font: 600 12px/1.4 ${DEV_FONT_MONO}; color: var(--ember-text); letter-spacing: 0.02em; }
h1 { margin: var(--s2) 0 var(--s3); font-size: clamp(20px, 3.2vw, 26px); line-height: 1.25; letter-spacing: -0.02em; font-weight: 650;
  overflow-wrap: anywhere; text-wrap: balance; }
.req { margin: 0; color: var(--muted); font: 13px/1.5 ${DEV_FONT_MONO}; overflow-wrap: anywhere; }
.req b { color: var(--text); font-weight: 600; }
.at { display: inline-block; margin-top: var(--s2); font: 13px/1.4 ${DEV_FONT_MONO}; color: var(--text); text-decoration: none;
  border-bottom: 1px solid var(--rule); overflow-wrap: anywhere; }
.at:hover { border-color: var(--faint); }

.src { margin: var(--s5) 0 0; border: 1px solid var(--rule); border-radius: var(--r-sm); overflow: hidden; }
.src-head { display: flex; justify-content: space-between; align-items: center; gap: var(--s3); padding: var(--s2) var(--s3);
  border-bottom: 1px solid var(--rule); font: 12.5px/1.4 ${DEV_FONT_MONO}; color: var(--muted); }
.src-head a { color: var(--text); text-decoration: none; white-space: nowrap; }
.src-head a:hover { text-decoration: underline; text-underline-offset: 3px; }
.code { overflow-x: auto; padding: var(--s2) 0; font: 13px/1.7 ${DEV_FONT_MONO}; }
.ln { display: flex; min-width: max-content; padding-right: var(--s4); border-left: 3px solid transparent; white-space: pre; }
.num { width: 52px; padding-right: var(--s3); flex: none; text-align: right; color: var(--faint); user-select: none; }
.ln.hot { background: var(--ember-wash); border-left-color: var(--ember); }
.ln.hot .num { color: var(--ember-text); }
.ln.hot .txt { font-weight: 600; }
.caret .txt { color: var(--ember-text); }

h2 { display: flex; align-items: baseline; gap: var(--s2); margin: var(--s6) 0 var(--s2); font: 600 11px/1 ${DEV_FONT_MONO};
  letter-spacing: 0.09em; text-transform: uppercase; color: var(--muted); }
h2 .n { font-weight: 500; letter-spacing: 0; text-transform: none; color: var(--faint); }

.hint { padding: var(--s3) 0; border-top: 1px solid var(--rule-soft); }
.hint:first-of-type { border-top: 0; }
.hint h3 { margin: 0 0 var(--s1); font-size: 15px; font-weight: 600; letter-spacing: -0.01em; }
.hint ul { margin: 0; padding: 0; list-style: none; }
.hint li { position: relative; padding-left: var(--s4); color: var(--muted); }
.hint li + li { margin-top: 2px; }
.hint li::before { content: "\\203a"; position: absolute; left: 0; color: var(--ember-text); font-family: ${DEV_FONT_MONO}; }

.frames { width: 100%; border-collapse: collapse; font-size: 13px; }
.frames td { padding: 7px var(--s3) 7px 0; border-top: 1px solid var(--rule-soft); vertical-align: baseline; }
.frames tr:first-child td { border-top: 0; }
.frames .i { width: 32px; font: 12px ${DEV_FONT_MONO}; color: var(--faint); }
.frames .fn { font: 13px ${DEV_FONT_MONO}; overflow-wrap: anywhere; color: var(--muted); }
.frames .loc { font: 13px ${DEV_FONT_MONO}; overflow-wrap: anywhere; color: var(--muted); }
.frames .loc a { color: inherit; text-decoration: none; }
.frames .loc a:hover { color: var(--text); text-decoration: underline; text-underline-offset: 3px; }
.frames tr.mine .fn { color: var(--text); font-weight: 600; }
.frames tr.mine .loc { color: var(--text); }
details { margin-top: var(--s3); }
summary { cursor: pointer; color: var(--muted); font-size: 13px; padding: var(--s1) 0; list-style-position: outside; }
summary:hover { color: var(--text); }
.none { margin: 0; color: var(--muted); }

.foot { display: flex; align-items: center; gap: var(--s2); padding: var(--s3) var(--s5); border-top: 1px solid var(--rule);
  color: var(--muted); font-size: 13px; }
.foot .keys { margin-left: auto; font: 12px ${DEV_FONT_MONO}; color: var(--faint); }
kbd { font: 12px ${DEV_FONT_MONO}; padding: 1px 5px; border: 1px solid var(--rule); border-radius: var(--r-sm); color: var(--muted); }
.btn { padding: 8px 12px; background: transparent; border: 1px solid var(--rule); border-radius: var(--r-sm); font-weight: 500;
  font-size: 13px; line-height: 1; cursor: pointer; text-decoration: none; color: var(--text); }
.btn:hover { border-color: var(--faint); background: var(--surface); }

.pill { position: fixed; left: var(--s4); bottom: var(--s4); pointer-events: auto; display: inline-flex; align-items: center; gap: var(--s2);
  padding: 8px 14px 8px 12px; background: var(--bg); border: 1px solid var(--rule); border-radius: 999px; cursor: pointer;
  font: 600 12.5px/1 ${DEV_FONT_SANS}; color: var(--text); box-shadow: 0 8px 28px rgba(0, 0, 0, 0.35); animation: fade 180ms var(--ease); }
.pill:hover { border-color: var(--faint); }
.pill .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--ember); }

@keyframes fade { from { opacity: 0; } }
@keyframes rise { from { opacity: 0; transform: translate(-50%, 8px); } }
@media (max-width: 640px) {
  .dialog { top: var(--s2); width: calc(100vw - var(--s2) * 2); max-height: calc(100vh - var(--s2) * 2); }
  .scroll { padding: var(--s4) var(--s4) var(--s5); }
  .bar { padding: var(--s3) var(--s4); }
  .foot { padding: var(--s3) var(--s4); flex-wrap: wrap; }
  .foot .keys { display: none; }
  .queue .at { display: none; }
}
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation-duration: 0.01ms !important; } }
`;

// Runs in the browser. It is written as a function and serialized into the page, so it
// is checked by TypeScript and cannot drift from the constants it reads. It may use
// only browser globals, plus CSS, MARK and DATA_ID, which the module prepends.
declare const CSS: string;
declare const MARK: string;
declare const DATA_ID: string;
declare const EVENTS: { renderError: string; serverError: string };
declare const document: any;
declare const window: any;
declare const location: any;
declare const navigator: any;

function overlayRuntime(): void {
  const MAX_ERRORS = 20;
  let errors: any[] = [];
  let index = 0;
  let open = false;
  let returnFocus: any = null;

  const host = document.createElement("kiln-overlay");
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = "<style>" + CSS + '</style><div id="app"></div>';
  const app = root.getElementById("app");

  const esc = (s: unknown) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour12: false });
  const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

  function mount() {
    if (!host.isConnected) document.documentElement.appendChild(host);
  }

  function frameRows(frames: any[], mine: boolean, offset: number): string {
    return frames
      .map((f: any, i: number) => {
        const loc = esc(f.file) + ":" + f.line + ":" + f.column;
        const link = f.editor ? '<a href="' + esc(f.editor) + '">' + loc + "</a>" : loc;
        return '<tr class="' + (mine ? "mine" : "other") + '"><td class="i">' +
          String(offset + i + 1).padStart(2, "0") + '</td><td class="fn">' + esc(f.fn) +
          '</td><td class="loc">' + link + "</td></tr>";
      })
      .join("");
  }

  function sourceBlock(o: any): string {
    if (!o || !o.code || !o.code.length) return "";
    const rows = o.code
      .map((l: any) => {
        const row = '<div class="ln' + (l.hot ? " hot" : "") + '"><span class="num">' + l.n +
          '</span><span class="txt">' + (esc(l.text) || " ") + "</span></div>";
        if (!l.hot) return row;
        const caret = '<div class="ln caret" aria-hidden="true"><span class="num"></span><span class="txt">' +
          " ".repeat(Math.max(0, o.column - 1)) + "^</span></div>";
        return row + caret;
      })
      .join("");
    const link = o.editor ? '<a href="' + esc(o.editor) + '">Open in editor \u2192</a>' : "";
    return '<figure class="src"><figcaption class="src-head"><span>' + esc(o.file) + "</span>" + link + "</figcaption>" +
      '<div class="code" tabindex="0" role="region" aria-label="Source around the error">' + rows + "</div></figure>";
  }

  function queue(): string {
    if (errors.length < 2) return "";
    const items = errors
      .map((e: any, i: number) =>
        '<li><button type="button" data-act="go" data-index="' + i + '" aria-current="' + (i === index) + '">' +
        '<span class="n">' + String(i + 1).padStart(2, "0") + '</span>' +
        '<span class="msg">' + esc(e.name) + ": " + esc(e.message) + "</span>" +
        '<span class="at">' + clock(e.at) + "</span></button></li>")
      .join("");
    return '<h2>All errors <span class="n">' + errors.length + "</span></h2>" +
      '<ol class="queue">' + items + "</ol>";
  }

  function pill() {
    const n = errors.length;
    return '<button class="pill" type="button" data-act="open"><span class="dot"></span>' +
      n + " " + plural(n, "error", "errors") + "</button>";
  }

  function render() {
    mount();
    if (errors.length === 0) {
      app.innerHTML = "";
      return;
    }
    if (!open) {
      app.innerHTML = pill();
      return;
    }
    const e = errors[index];
    const mine = e.frames.filter((f: any) => f.app);
    const other = e.frames.filter((f: any) => !f.app);
    const kind = e.kind === "runtime" ? "Runtime error" : "Server error";
    const multi = errors.length > 1;
    const pager = multi
      ? '<span class="pager"><button class="icon" type="button" data-act="prev" aria-label="Previous error"' +
        (index === 0 ? " disabled" : "") + ">\u2190</button>" + (index + 1) + " / " + errors.length +
        '<button class="icon" type="button" data-act="next" aria-label="Next error"' +
        (index === errors.length - 1 ? " disabled" : "") + ">\u2192</button></span>"
      : "";
    const hints = e.hints.length
      ? "<h2>What to try</h2>" + e.hints.map((h: any) =>
        '<div class="hint"><h3>' + esc(h.title) + "</h3><ul>" +
        h.steps.map((s: string) => "<li>" + esc(s) + "</li>").join("") + "</ul></div>").join("")
      : "";
    const origin = e.origin
      ? '<a class="at" href="' + esc(e.origin.editor || "#") + '">' + esc(e.origin.file) + ":" +
        e.origin.line + ":" + e.origin.column + "</a>"
      : "";

    app.innerHTML =
      '<div class="backdrop" data-act="close"></div>' +
      '<section class="dialog" role="dialog" aria-modal="true" aria-labelledby="kiln-title" tabindex="-1">' +
        '<header class="bar">' + '<span class="brand">' + MARK + "Kiln</span>" +
          '<span class="kind">' + kind + "</span>" + pager +
          '<span class="spacer"></span>' +
          '<button class="icon" type="button" data-act="close" aria-label="Close error overlay">\u2715</button>' +
        "</header>" +
        '<div class="scroll">' +
          queue() +
          '<p class="name">' + esc(e.name) + "</p>" +
          '<h1 id="kiln-title">' + esc(e.message) + "</h1>" +
          '<p class="req"><b>' + esc(e.method) + "</b> " + esc(e.pathname) + " \u00b7 " + clock(e.at) + "</p>" +
          origin +
          sourceBlock(e.origin) +
          hints +
          "<h2>Call stack <span class=\"n\">" + mine.length + " in your code</span></h2>" +
          (mine.length
            ? '<table class="frames"><tbody>' + frameRows(mine, true, 0) + "</tbody></table>"
            : '<p class="none">No frames from your code.</p>') +
          (other.length
            ? "<details><summary>" + other.length + " internal " + plural(other.length, "frame", "frames") +
              '</summary><table class="frames"><tbody>' + frameRows(other, false, mine.length) +
              "</tbody></table></details>"
            : "") +
        "</div>" +
        '<footer class="foot">' +
          '<button class="btn" type="button" data-act="copy">Copy stack</button>' +
          (e.origin && e.origin.editor ? '<a class="btn" href="' + esc(e.origin.editor) + '">Open in editor</a>' : "") +
          '<span class="keys">' + (multi ? "<kbd>\u2190</kbd> <kbd>\u2192</kbd> switch \u00b7 " : "") +
          "<kbd>Esc</kbd> close</span>" +
        "</footer>" +
      "</section>";

    const dialog = app.querySelector(".dialog");
    if (dialog && !root.activeElement) dialog.focus();
  }

  function show(i: number) {
    index = Math.max(0, Math.min(errors.length - 1, i));
    open = true;
    render();
  }

  function add(err: any) {
    if (!err || typeof err.message !== "string") return;
    const duplicate = errors.some((e: any) =>
      e.id === err.id || (e.message === err.message && e.kind === err.kind && Math.abs(e.at - err.at) < 1500));
    if (duplicate) return;
    if (!open) returnFocus = document.activeElement;
    errors.push(err);
    if (errors.length > MAX_ERRORS) {
      errors.shift();
    }
    show(errors.length - 1);
  }

  function clearRuntime() {
    errors = errors.filter((e: any) => e.kind !== "runtime");
    index = Math.min(index, Math.max(0, errors.length - 1));
    if (errors.length === 0) open = false;
    render();
  }

  function closeDialog() {
    open = false;
    render();
    if (returnFocus && returnFocus.focus) {
      try { returnFocus.focus(); } catch (_) { /* the element may be gone */ }
    }
  }

  async function copyStack(btn: any) {
    const done = (text: string) => {
      btn.textContent = text;
      setTimeout(() => { btn.textContent = "Copy stack"; }, 1500);
    };
    if (!navigator.clipboard) return done("Clipboard unavailable");
    try {
      await navigator.clipboard.writeText(errors[index].stack);
      done("Copied");
    } catch (_) {
      done("Copy failed");
    }
  }

  app.addEventListener("click", (ev: any) => {
    const el = ev.target && ev.target.closest ? ev.target.closest("[data-act]") : null;
    if (!el) return;
    const act = el.getAttribute("data-act");
    if (act === "close") closeDialog();
    else if (act === "open") show(errors.length - 1);
    else if (act === "prev") show(index - 1);
    else if (act === "next") show(index + 1);
    else if (act === "go") show(Number(el.getAttribute("data-index")));
    else if (act === "copy") copyStack(el);
  });

  document.addEventListener("keydown", (ev: any) => {
    if (!open || errors.length === 0) return;
    if (ev.key === "Escape") {
      ev.preventDefault();
      closeDialog();
      return;
    }
    if (ev.key === "ArrowLeft" && index > 0) show(index - 1);
    else if (ev.key === "ArrowRight" && index < errors.length - 1) show(index + 1);
    else if (ev.key === "Tab") trapFocus(ev);
  }, true);

  function trapFocus(ev: any) {
    const dialog = app.querySelector(".dialog");
    if (!dialog) return;
    const items: any[] = Array.from(dialog.querySelectorAll("button:not([disabled]), a[href], [tabindex='0'], summary"));
    if (items.length === 0) return;
    const at = items.indexOf(root.activeElement);
    const next = ev.shiftKey
      ? (at <= 0 ? items.length - 1 : at - 1)
      : (at === items.length - 1 ? 0 : at + 1);
    ev.preventDefault();
    items[next].focus();
  }

  // ---- Errors caught in the browser ----

  function parseStack(stack: string): any[] {
    const frames: any[] = [];
    for (const raw of String(stack || "").split("\n")) {
      const line = raw.trim();
      let m = line.match(/^at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?$/);
      let fn: string, file: string, ln: string, col: string;
      if (m) { fn = m[1] || "<anonymous>"; file = m[2]; ln = m[3]; col = m[4]; }
      else if ((m = line.match(/^(.*?)@(.+?):(\d+):(\d+)$/))) { fn = m[1] || "<anonymous>"; file = m[2]; ln = m[3]; col = m[4]; }
      else continue;
      let shown = file;
      try { shown = decodeURIComponent(new URL(file).pathname).replace(/^\//, ""); } catch (_) { /* not a URL */ }
      frames.push({
        fn, file: shown, line: Number(ln), column: Number(col),
        app: !/node_modules|^@(vite|id|fs)\b|\/@(vite|id)\//.test(shown),
        editor: null,
      });
    }
    return frames;
  }

  function fromBrowser(value: unknown, fallback: string): any {
    const err: any = value instanceof Error ? value : null;
    const message = err ? err.message : typeof value === "string" ? value : fallback || "Unknown error";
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

  const ignorable = (msg: unknown) => !msg || msg === "Script error." || /ResizeObserver loop/.test(String(msg));

  window.addEventListener("error", (ev: any) => {
    if (ev.target && ev.target !== window) return; // failed <img> or <script> loads are not JS errors
    if (ignorable(ev.message)) return;
    add(fromBrowser(ev.error || ev.message, ev.message));
  });
  window.addEventListener("unhandledrejection", (ev: any) => {
    const reason = ev.reason;
    const msg = reason instanceof Error ? reason.message : String(reason);
    if (ignorable(msg)) return;
    add(fromBrowser(reason, msg));
  });
  // Kiln's ErrorBoundary reports here, because React swallows the errors it catches.
  window.addEventListener(EVENTS.renderError, (ev: any) => add(fromBrowser(ev.detail, "Render error")));
  // A failed loader request sends its payload, built on the server, to here.
  window.addEventListener(EVENTS.serverError, (ev: any) => add(ev.detail));

  // ---- Errors embedded by the server, and hot updates ----

  const embedded = document.getElementById(DATA_ID);
  if (embedded) {
    try { add(JSON.parse(embedded.textContent)); } catch (_) { /* malformed payload: nothing to show */ }
  }

  // Lets ErrorBoundary know an overlay is up, so it keeps the last render underneath.
  // The HMR hook lives in overlayClientSource, outside this function, so bundling cannot rewrite it.
  window.__kilnOverlay = true;
  window.__kilnClearRuntime = clearRuntime;
  mount();
}

const OVERLAY_RUNTIME_SOURCE = overlayRuntime.toString();

export function overlayClientSource(): string {
  return (
    `const CSS = ${JSON.stringify(OVERLAY_CSS)};\n` +
    `const MARK = ${JSON.stringify(kilnMark(16))};\n` +
    `const DATA_ID = ${JSON.stringify(OVERLAY_DATA_ID)};\n` +
    `const EVENTS = ${JSON.stringify(OVERLAY_EVENTS)};\n` +
    `(${OVERLAY_RUNTIME_SOURCE})();\n` +
    // A module update replaced the code that threw, so browser errors no longer apply.
    // Server errors stay until the page reloads, because the server still has the failure.
    `if (import.meta.hot) import.meta.hot.on("vite:afterUpdate", () => window.__kilnClearRuntime && window.__kilnClearRuntime());\n`
  );
}

const NO_TAGS = (s: string) => s.replace(/</g, "\\u003c");

// Adds the overlay to a page. With an error, the page carries the payload, so the
// overlay opens over the blank page on the first paint.
export function injectOverlay(html: string, error?: OverlayError): string {
  let out = html;
  if (error && !out.includes(`id="${OVERLAY_DATA_ID}"`)) {
    const data = `<script type="application/json" id="${OVERLAY_DATA_ID}">${NO_TAGS(JSON.stringify(error))}</script>`;
    out = /<\/body>/i.test(out) ? out.replace(/<\/body>/i, `${data}</body>`) : out + data;
  }
  if (!out.includes(OVERLAY_MODULE)) {
    // In <head> so it runs before the app's own module, and catches errors from the first render.
    const tag = `<script type="module" src="/@id/__x00__${OVERLAY_MODULE}"></script>`;
    out = /<head[^>]*>/i.test(out) ? out.replace(/<head[^>]*>/i, (m) => `${m}${tag}`) : tag + out;
  }
  return out;
}

// Stands in for the page when a request fails before any page has rendered.
export function blankPage(title: string): string {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(title)}</title>
<style>:root{color-scheme:light dark}html,body{margin:0;min-height:100%;background:#0c0c0e;color:#f5f5f4}@media (prefers-color-scheme: light){html,body{background:#faf8f5;color:#1c1917}}</style>
</head><body></body></html>`;
}

// Serves the overlay runtime as a virtual module, so import.meta.hot exists.
// Only the dev server adds this plugin.
export function overlayPlugin(): Plugin {
  const id = `\0${OVERLAY_MODULE}`;
  return {
    name: "kiln:overlay",
    resolveId(source) {
      if (source === OVERLAY_MODULE) return id;
    },
    load(loaded) {
      if (loaded === id) return overlayClientSource();
    },
  };
}

import fs from "node:fs";
import path from "node:path";
import { paths } from "./paths";
import { colors } from "./log";
import { diagnose, type Hint } from "./hints";

export interface Frame {
  fn: string;
  file: string;
  line: number;
  column: number;
}

interface CodeLine {
  n: number;
  text: string;
  hot: boolean;
}

const norm = (p: string) => p.replace(/\\/g, "/");
const rootNorm = norm(paths.root);
const toError = (err: unknown) => (err instanceof Error ? err : new Error(String(err)));
const rel = (file: string) => norm(path.relative(paths.root, file));
const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const editorLink = (f: Frame) => `vscode://file/${encodeURI(norm(f.file))}:${f.line}:${f.column}`;

export function parseFrames(stack: string): Frame[] {
  const frames: Frame[] = [];
  for (const raw of stack.split("\n")) {
    const m = raw.trim().match(/^at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?$/);
    if (!m) continue;
    frames.push({
      fn: m[1] ?? "<anonymous>",
      // Dev URLs carry a ?t=timestamp suffix, which is not part of the path.
      file: m[2].replace(/^file:\/\/\/?/, "").split("?")[0],
      line: Number(m[3]),
      column: Number(m[4]),
    });
  }
  return frames;
}

// Frames from the project, not from node_modules.
export function isAppFrame(f: Frame): boolean {
  const n = norm(f.file);
  return n.startsWith(rootNorm) && !n.includes("/node_modules/");
}

function findOrigin(frames: Frame[]): Frame | undefined {
  return frames.find((f) => isAppFrame(f) && fs.existsSync(f.file));
}

function codeLines(f: Frame, radius = 3): CodeLine[] {
  try {
    const lines = fs.readFileSync(f.file, "utf8").split(/\r?\n/);
    const from = Math.max(1, f.line - radius);
    const to = Math.min(lines.length, f.line + radius);
    const out: CodeLine[] = [];
    for (let n = from; n <= to; n++) out.push({ n, text: lines[n - 1] ?? "", hot: n === f.line });
    return out;
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Terminal
// ---------------------------------------------------------------------------

function terminalCode(f: Frame): string[] {
  const lines = codeLines(f, 3);
  const width = String(lines[lines.length - 1]?.n ?? 0).length;
  const rows: string[] = [];
  for (const l of lines) {
    const num = String(l.n).padStart(width);
    if (l.hot) {
      rows.push(`${colors.red("▸")} ${colors.red(num)} ${colors.gray("│")} ${l.text}`);
      rows.push(`  ${" ".repeat(width)} ${colors.gray("│")} ${" ".repeat(Math.max(0, f.column - 1))}${colors.red("^")}`);
    } else {
      rows.push(`  ${colors.gray(num)} ${colors.gray("│")} ${colors.gray(l.text)}`);
    }
  }
  return rows;
}

export function printError(err: unknown, context: string) {
  const error = toError(err);
  const frames = parseFrames(error.stack ?? "");
  const origin = findOrigin(frames);
  const hints = diagnose(error, frames);
  const appFrames = frames.filter(isAppFrame);
  const hidden = frames.length - appFrames.length;
  const c = colors;
  const lines: string[] = [""];

  lines.push(`  ${c.red("✖")} ${c.bold(c.red(error.name))} ${c.bold(error.message)}`);
  lines.push(`    ${c.gray(context)}`);

  if (origin) {
    lines.push("");
    lines.push(`    ${c.gray("at")} ${c.cyan(`${rel(origin.file)}:${origin.line}:${origin.column}`)}`);
    lines.push("");
    for (const row of terminalCode(origin)) lines.push(`    ${row}`);
  }

  for (const hint of hints) {
    lines.push("");
    lines.push(`    ${c.yellow("hint")} ${c.bold(hint.title)}`);
    for (const step of hint.steps) lines.push(`      ${c.gray("›")} ${step}`);
  }

  if (appFrames.length > 0) {
    lines.push("");
    lines.push(`    ${c.gray("stack")}`);
    for (const f of appFrames.slice(0, 6)) {
      lines.push(`      ${c.dim(f.fn.padEnd(28))} ${c.gray(`${rel(f.file)}:${f.line}`)}`);
    }
  }
  if (hidden > 0) lines.push(`    ${c.gray(`+ ${hidden} internal frames`)}`);

  lines.push("");
  console.error(lines.join("\n"));
}

export interface OverlayError {
  message: string;
  code?: string;
  stack?: string;
}

// ---------------------------------------------------------------------------
// Dev overlay (HTML)
// ---------------------------------------------------------------------------

const OVERLAY_CSS = `
:root {
  --bg: #0e1116; --panel: #161b22; --line: #262d38; --text: #e6edf3; --muted: #8b949e;
  --accent: #f85149; --link: #79c0ff; --warn: #e3b341; --hot: rgba(248, 81, 73, 0.14);
  color-scheme: dark;
}
@media (prefers-color-scheme: light) {
  :root {
    --bg: #f6f8fa; --panel: #ffffff; --line: #d0d7de; --text: #1f2328; --muted: #656d76;
    --accent: #cf222e; --link: #0550ae; --warn: #9a6700; --hot: rgba(207, 34, 46, 0.1);
    color-scheme: light;
  }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--text);
  font: 14px/1.55 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
.overlay[hidden] { display: none; }
.bar { position: sticky; top: 0; z-index: 1; display: flex; align-items: center; gap: 16px;
  padding: 10px 24px; background: var(--panel); border-bottom: 1px solid var(--line); flex-wrap: wrap; }
.brand { font-weight: 700; }
.route { display: flex; gap: 8px; align-items: center; color: var(--muted);
  font: 13px ui-monospace, SFMono-Regular, Consolas, monospace; }
.method { color: var(--text); font-weight: 600; }
.actions { margin-left: auto; display: flex; gap: 8px; }
button { font: inherit; font-size: 13px; padding: 5px 10px; border-radius: 6px; cursor: pointer;
  border: 1px solid var(--line); background: transparent; color: var(--text); }
main { max-width: 1040px; margin: 0 auto; padding: 28px 24px 64px; display: grid; gap: 16px; }
.kind { margin: 0; color: var(--accent); font: 600 12px ui-monospace, monospace;
  text-transform: uppercase; letter-spacing: 0.08em; }
.hero h1 { margin: 6px 0 10px; font-size: 22px; line-height: 1.35; word-break: break-word; }
.where { color: var(--link); text-decoration: none; font: 13px ui-monospace, monospace; }
.card { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; overflow: hidden; }
.card h2 { margin: 0; font-size: 14px; padding: 12px 16px; border-bottom: 1px solid var(--line); }
.hint { border-color: color-mix(in srgb, var(--warn) 45%, var(--line)); }
.hint h2 { color: var(--warn); }
.hint ul { margin: 0; padding: 12px 16px 14px 36px; }
.card-head { display: flex; justify-content: space-between; align-items: center; gap: 12px;
  padding: 10px 16px; border-bottom: 1px solid var(--line); color: var(--muted); font-size: 13px; }
.open { color: var(--link); text-decoration: none; }
.code { overflow: auto; padding: 8px 0; font: 13px/1.7 ui-monospace, SFMono-Regular, Consolas, monospace; }
.ln { display: flex; white-space: pre; padding: 0 16px; }
.num { width: 48px; flex: none; color: var(--muted); user-select: none; }
.ln.hot { background: var(--hot); }
.ln.hot .txt { font-weight: 600; }
.caret-row .txt { color: var(--accent); }
.frames { margin: 0; padding: 8px 16px 12px 44px; }
.frames li { padding: 4px 0; }
.frames a { color: var(--link); text-decoration: none; font: 13px ui-monospace, monospace; word-break: break-all; }
.fn { color: var(--muted); margin-right: 10px; font: 13px ui-monospace, monospace; }
.none { color: var(--muted); list-style: none; margin-left: -28px; }
details.internal { border-top: 1px solid var(--line); }
details.internal summary { cursor: pointer; color: var(--muted); padding: 10px 16px; }
details.internal .frames { padding-top: 0; }
footer { text-align: center; color: var(--muted); font-size: 13px; }
`;

const OVERLAY_JS = `
(function () {
  var raw = document.getElementById("raw").content.textContent;
  var copy = document.getElementById("copy");
  copy.onclick = function () {
    if (!navigator.clipboard) return;
    navigator.clipboard.writeText(raw).then(function () {
      copy.textContent = "Copied";
      setTimeout(function () { copy.textContent = "Copy stack"; }, 1500);
    });
  };
  function hide() { document.querySelector(".overlay").hidden = true; }
  document.getElementById("dismiss").onclick = hide;
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") hide(); });
})();
`;

function frameItem(f: Frame): string {
  return `<li><span class="fn">${esc(f.fn)}</span><a href="${editorLink(f)}">${esc(rel(f.file))}:${f.line}:${f.column}</a></li>`;
}

function hintCard(h: Hint): string {
  return `<section class="card hint"><h2>${esc(h.title)}</h2><ul>${h.steps
    .map((s) => `<li>${esc(s)}</li>`)
    .join("")}</ul></section>`;
}

function sourceCard(f: Frame): string {
  const rows = codeLines(f, 4)
    .map((l) => {
      const row = `<div class="ln${l.hot ? " hot" : ""}"><span class="num">${l.n}</span><span class="txt">${esc(l.text) || " "
        }</span></div>`;
      if (!l.hot) return row;
      const caret = `<div class="ln caret-row"><span class="num"></span><span class="txt" style="white-space:pre">${" ".repeat(
        Math.max(0, f.column - 1)
      )}<span>^</span></span></div>`;
      return row + caret;
    })
    .join("");

  return `<section class="card">
    <div class="card-head"><span>Source</span><a class="open" href="${editorLink(f)}">Open in editor →</a></div>
    <div class="code">${rows}</div>
  </section>`;
}

export function renderDevError(err: unknown, meta: { method: string; pathname: string }): string {
  const error = toError(err);
  const frames = parseFrames(error.stack ?? "");
  const origin = findOrigin(frames);
  const hints = diagnose(error, frames);
  const appFrames = frames.filter(isAppFrame);
  const internal = frames.filter((f) => !isAppFrame(f));
  const time = new Date().toLocaleTimeString();

  const where = origin
    ? `<a class="where" href="${editorLink(origin)}">${esc(rel(origin.file))}:${origin.line}:${origin.column}</a>`
    : "";

  const internalBlock = internal.length
    ? `<details class="internal"><summary>${internal.length} internal frames</summary><ol class="frames">${internal
      .map(frameItem)
      .join("")}</ol></details>`
    : "";

  const appList = appFrames.length
    ? appFrames.map(frameItem).join("")
    : `<li class="none">No frames from your code</li>`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(error.name)}: ${esc(error.message)}</title>
<style>${OVERLAY_CSS}</style>
</head>
<body>
<div class="overlay">
  <header class="bar">
    <span class="brand">Kiln</span>
    <span class="route"><span class="method">${esc(meta.method)}</span>${esc(meta.pathname)}</span>
    <span class="route">${esc(time)}</span>
    <div class="actions">
      <button id="copy" type="button">Copy stack</button>
      <button id="dismiss" type="button">Dismiss</button>
    </div>
  </header>
  <main>
    <section class="hero">
      <p class="kind">${esc(error.name)}</p>
      <h1>${esc(error.message)}</h1>
      ${where}
    </section>
    ${hints.map(hintCard).join("")}
    ${origin ? sourceCard(origin) : ""}
    <section class="card">
      <div class="card-head"><span>Call stack</span><span>${appFrames.length} in your code</span></div>
      <ol class="frames">${appList}</ol>
      ${internalBlock}
    </section>
    <footer>Save a file to reload. Press Esc to dismiss.</footer>
  </main>
</div>
<template id="raw">${esc(error.stack ?? error.message)}</template>
<script>${OVERLAY_JS}</script>
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// Production page
// ---------------------------------------------------------------------------

export function renderProdError(requestId: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Server error</title>
<style>
  :root { color-scheme: light dark; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #fafafa; color: #111;
    font: 16px/1.6 system-ui, -apple-system, "Segoe UI", sans-serif; }
  @media (prefers-color-scheme: dark) { body { background: #0e1116; color: #e6edf3; } }
  main { max-width: 420px; padding: 32px; text-align: center; }
  .status { margin: 0; font-size: 56px; font-weight: 700; color: #dc2626; }
  .ref { font: 13px ui-monospace, monospace; opacity: 0.7; }
  a { color: inherit; }
</style>
</head>
<body>
<main>
  <p class="status">500</p>
  <h1 style="font-size: 22px; margin: 8px 0;">Something went wrong</h1>
  <p>The error was logged on the server.</p>
  <p class="ref">Reference ${esc(requestId)}</p>
  <p><a href="/">Back to home</a></p>
</main>
</body>
</html>`;
}
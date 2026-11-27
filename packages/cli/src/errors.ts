// packages/cli/src/errors.ts
import fs from "node:fs";
import path from "node:path";
import { paths } from "./paths";
import { colors } from "./log";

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
      file: m[2].replace(/^file:\/\/\/?/, ""),
      line: Number(m[3]),
      column: Number(m[4]),
    });
  }
  return frames;
}

const isUserFile = (file: string) => {
  const n = norm(file);
  return n.startsWith(rootNorm) && !n.includes("/node_modules/");
};

function findOrigin(frames: Frame[]): Frame | undefined {
  return frames.find((f) => isUserFile(f.file) && fs.existsSync(f.file));
}

function codeLines(f: Frame, radius = 2): CodeLine[] {
  try {
    const lines = fs.readFileSync(f.file, "utf8").split(/\r?\n/);
    const from = Math.max(1, f.line - radius);
    const to = Math.min(lines.length, f.line + radius);
    const out: CodeLine[] = [];
    for (let n = from; n <= to; n++) {
      out.push({ n, text: lines[n - 1] ?? "", hot: n === f.line });
    }
    return out;
  } catch {
    return [];
  }
}

// Terminal output
export function printError(err: unknown, context: string) {
  const error = toError(err);
  const origin = findOrigin(parseFrames(error.stack ?? ""));

  console.error("");
  console.error(colors.red(colors.bold(`  ${error.name}: ${error.message}`)));
  console.error(colors.dim(`  ${context}`));

  if (origin) {
    console.error(`\n  ${colors.cyan(`${rel(origin.file)}:${origin.line}:${origin.column}`)}`);
    for (const l of codeLines(origin)) {
      const mark = l.hot ? colors.red(">") : " ";
      const num = colors.dim(String(l.n).padStart(4));
      console.error(`  ${mark} ${num} ${colors.dim("│")} ${l.hot ? l.text : colors.dim(l.text)}`);
      if (l.hot) {
        console.error(`       ${colors.dim("│")} ${" ".repeat(origin.column - 1)}${colors.red("^")}`);
      }
    }
  }
  console.error("");
}

// Dev overlay (HTML)
export function renderDevError(err: unknown, meta: { method: string; pathname: string }): string {
  const error = toError(err);
  const frames = parseFrames(error.stack ?? "");
  const origin = findOrigin(frames);

  const source = origin
    ? `<section class="card">
        <div class="card-head">
          <span>Source</span>
          <a href="${editorLink(origin)}">${esc(rel(origin.file))}:${origin.line}:${origin.column}</a>
        </div>
        <pre class="code">${codeLines(origin, 5)
          .map(
            (l) =>
              `<div class="ln${l.hot ? " hot" : ""}"><span class="num">${l.n}</span><span class="txt">${esc(l.text) || " "}</span></div>`
          )
          .join("")}</pre>
      </section>`
    : "";

  const stack = frames
    .map((f) => {
      const internal = !isUserFile(f.file);
      return `<li class="${internal ? "internal" : ""}">
        <span class="fn">${esc(f.fn)}</span>
        <a href="${editorLink(f)}">${esc(rel(f.file))}:${f.line}:${f.column}</a>
      </li>`;
    })
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${esc(error.name)}: ${esc(error.message)}</title>
  <style>
    :root { color-scheme: dark; --bg:#0f1115; --panel:#171a21; --line:#262b36; --text:#e5e7eb; --muted:#8b93a7; --accent:#67e8f9; }
    * { box-sizing: border-box; }
    body { margin: 0; background: var(--bg); color: var(--text); font: 14px/1.6 ui-sans-serif, system-ui, sans-serif; }
    header { padding: 28px 32px; background: linear-gradient(135deg, #7f1d1d, #1e1b4b); border-bottom: 1px solid var(--line); }
    .badge { display: inline-block; font: 12px ui-monospace, monospace; padding: 2px 10px; border-radius: 999px; background: rgba(255,255,255,.12); margin-bottom: 10px; }
    .kind { color: #fecaca; font: 13px ui-monospace, monospace; }
    h1 { margin: 4px 0 0; font-size: 20px; color: #fff; word-break: break-word; }
    main { padding: 24px 32px; display: grid; gap: 20px; max-width: 1100px; }
    .card { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; overflow: hidden; }
    .card-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 10px 14px; border-bottom: 1px solid var(--line); font-weight: 600; }
    a { color: var(--accent); text-decoration: none; font: 13px ui-monospace, monospace; }
    a:hover { text-decoration: underline; }
    .code { margin: 0; padding: 8px 0; overflow: auto; font: 13px/1.7 ui-monospace, Consolas, monospace; }
    .ln { display: flex; white-space: pre; padding: 0 14px; }
    .ln .num { width: 48px; color: var(--muted); user-select: none; flex-shrink: 0; }
    .ln.hot { background: rgba(248,113,113,.18); }
    .ln.hot .num, .ln.hot .txt { color: #fff; }
    .stack { margin: 0; padding: 10px 14px; list-style: none; }
    .stack li { padding: 5px 0; border-bottom: 1px dashed var(--line); }
    .stack li:last-child { border-bottom: 0; }
    .stack li.internal { opacity: .45; }
    .fn { color: #c4b5fd; font: 13px ui-monospace, monospace; margin-right: 8px; }
    button { background: var(--line); color: var(--text); border: 1px solid #343a48; border-radius: 6px; padding: 4px 10px; cursor: pointer; font: inherit; }
    .hint { color: var(--muted); font-size: 12px; }
  </style>
</head>
<body>
  <div class="overlay">
    <header>
      <span class="badge">${esc(meta.method)} ${esc(meta.pathname)}</span>
      <div class="kind">${esc(error.name)}</div>
      <h1>${esc(error.message)}</h1>
    </header>
    <main>
      ${source}
      <section class="card">
        <div class="card-head">
          <span>Call stack</span>
          <button id="copy">Copy</button>
        </div>
        <ol class="stack">${stack}</ol>
      </section>
      <p class="hint">Fix the file and save. The page reloads automatically. Press Esc to hide this overlay.</p>
    </main>
  </div>
  <template id="raw">${esc(error.stack ?? error.message)}</template>
  <script>
    document.getElementById("copy").onclick = async (e) => {
      const text = document.getElementById("raw").content.textContent;
      await navigator.clipboard.writeText(text);
      e.target.textContent = "Copied";
    };
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") document.querySelector(".overlay").style.display = "none";
    });
  </script>
</body>
</html>`;
}

// Production page
export function renderProdError(requestId: string): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>500 · Server error</title>
  <style>
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f8fafc; color: #0f172a; font: 16px/1.6 system-ui, sans-serif; }
    main { text-align: center; padding: 2rem; }
    h1 { font-size: 4rem; margin: 0; color: #dc2626; }
    code { background: #e2e8f0; padding: 2px 8px; border-radius: 6px; }
    a { color: #2563eb; }
  </style>
</head>
<body>
  <main>
    <h1>500</h1>
    <p>Something went wrong on our side.</p>
    <p>Reference: <code>${esc(requestId)}</code></p>
    <p><a href="/">Back to home</a></p>
  </main>
</body>
</html>`;
}
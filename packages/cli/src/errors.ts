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

// ---------------------------------------------------------------------------
// Overlay payload
// ---------------------------------------------------------------------------

// What the dev overlay receives. It is serialized into the page or sent as JSON,
// so it carries plain data only: the source snippet and the hints are computed here,
// where the files are readable.
export interface OverlayFrame {
  fn: string;
  file: string;
  line: number;
  column: number;
  app: boolean;
  editor: string | null;
}

export interface OverlayCodeLine {
  n: number;
  text: string;
  hot: boolean;
}

export interface OverlayOrigin {
  file: string;
  line: number;
  column: number;
  editor: string | null;
  code: OverlayCodeLine[];
}

export interface OverlayError {
  id: string;
  kind: "server" | "runtime";
  name: string;
  message: string;
  method: string;
  pathname: string;
  forPath: string;
  at: number;
  stack: string;
  origin: OverlayOrigin | null;
  hints: Hint[];
  frames: OverlayFrame[];
}

const relSafe = (file: string) => {
  const n = norm(file);
  return n.startsWith(rootNorm + "/") ? n.slice(rootNorm.length + 1) : n;
};

let errorSeq = 0;

// Builds the overlay payload for an error raised while the dev server handled a request.
export function toOverlayError(
  err: unknown,
  meta: { method: string; pathname: string; forPath?: string; kind?: "server" | "runtime" }
): OverlayError {
  const error = toError(err);
  const frames = parseFrames(error.stack ?? "");
  const origin = findOrigin(frames);
  return {
    id: `s${Date.now().toString(36)}${(errorSeq++).toString(36)}`,
    kind: meta.kind ?? "server",
    name: error.name,
    message: error.message,
    method: meta.method,
    pathname: meta.pathname,
    forPath: meta.forPath ?? meta.pathname,
    at: Date.now(),
    stack: error.stack ?? error.message,
    origin: origin
      ? {
        file: relSafe(origin.file),
        line: origin.line,
        column: origin.column,
        editor: editorLink(origin),
        code: codeLines(origin, 4),
      }
      : null,
    hints: diagnose(error, frames),
    frames: frames.map((f) => {
      const app = isAppFrame(f);
      return {
        fn: f.fn,
        file: relSafe(f.file),
        line: f.line,
        column: f.column,
        app,
        editor: app ? editorLink(f) : null,
      };
    }),
  };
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
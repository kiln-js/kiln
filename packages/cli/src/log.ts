// packages/cli/src/log.ts
const useColor = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;

type Paint = (s: string) => string;
type RGB = [number, number, number];

const sgr = (open: string, close: string): Paint => (s) =>
  useColor ? `\x1b[${open}m${s}\x1b[${close}m` : s;
const fg = (r: number, g: number, b: number): Paint => sgr(`38;2;${r};${g};${b}`, "39");

export const colors = {
  bold: sgr("1", "22"),
  dim: sgr("2", "22"),
  red: sgr("31", "39"),
  yellow: sgr("33", "39"),
  cyan: sgr("36", "39"),
  // Kiln palette
  fire: fg(255, 122, 69),
  ember: fg(255, 92, 122),
  mint: fg(94, 234, 212),
  violet: fg(167, 139, 250),
  sky: fg(125, 211, 252),
  gray: fg(120, 124, 140),
};

const pill = (label: string, [r, g, b]: RGB) =>
  sgr(`48;2;${r};${g};${b};1;38;2;20;20;24`, "49;22;39")(` ${label} `);

const strip = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "");
export const visible = (s: string) => [...strip(s)].length;

const METHOD_COLORS: Record<string, Paint> = {
  GET: colors.sky,
  POST: colors.mint,
  PUT: colors.violet,
  PATCH: colors.violet,
  DELETE: colors.ember,
};
export const methodColor = (m: string): Paint => METHOD_COLORS[m] ?? colors.bold;

export const statusColor = (s: number): Paint =>
  s >= 500 ? colors.ember : s >= 400 ? colors.yellow : s >= 300 ? colors.violet : colors.mint;

export function gradient(text: string, from: RGB, to: RGB): string {
  if (!useColor) return text;
  const chars = [...text];
  const painted = chars
    .map((ch, i) => {
      const t = chars.length < 2 ? 0 : i / (chars.length - 1);
      const [r, g, b] = from.map((v, k) => Math.round(v + (to[k] - v) * t));
      return `\x1b[38;2;${r};${g};${b}m${ch}`;
    })
    .join("");
  return `${painted}\x1b[39m`;
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} kB`;
  return `${(bytes / 1024 ** 2).toFixed(2)} MB`;
}

export const log = {
  info: (msg: string) => console.log(`${pill("kiln", [255, 122, 69])} ${msg}`),
  step: (msg: string) => console.log(`  ${colors.gray("›")} ${msg}`),
  success: (msg: string) => console.log(`  ${colors.mint("✔")} ${msg}`),
  warn: (msg: string) => console.log(`  ${colors.yellow("⚠")} ${colors.yellow(msg)}`),
  error: (msg: string) => console.error(`  ${colors.ember("✖")} ${colors.ember(msg)}`),
  change: (file: string) => console.log(`  ${colors.violet("↻")} ${colors.dim("changed")} ${file}`),
  request(method: string, pathname: string, status: number, time: string) {
    const verb = methodColor(method)(method.padEnd(6));
    console.log(
      `  ${colors.gray("›")} ${verb}${colors.bold(pathname)} ${statusColor(status)(String(status))} ${colors.gray(time)}`
    );
  },
};

// Animated spinner on a terminal, a plain line otherwise.
export function spinner(label: string) {
  const start = performance.now();

  if (!useColor) {
    console.log(`  › ${label}`);
    return {
      done(ok = true, note = "") {
        console.log(`  ${ok ? "✔" : "✖"} ${label} ${note}`.trimEnd());
      },
    };
  }

  const frames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
  let i = 0;
  const draw = () =>
    process.stdout.write(`\r\x1b[2K  ${colors.fire(frames[i++ % frames.length])} ${label}`);
  draw();
  const timer = setInterval(draw, 80);

  return {
    done(ok = true, note = "") {
      clearInterval(timer);
      const icon = ok ? colors.mint("✔") : colors.ember("✖");
      const text = ok ? label : colors.ember(label);
      const time = colors.gray(formatDuration(performance.now() - start));
      process.stdout.write(`\r\x1b[2K  ${icon} ${text} ${time}${note ? ` ${note}` : ""}\n`);
    },
  };
}

// Runs fn under a spinner. Shows a red cross and rethrows on failure.
export async function task<T>(label: string, fn: () => Promise<T>): Promise<T> {
  const s = spinner(label);
  try {
    const result = await fn();
    s.done(true);
    return result;
  } catch (err) {
    s.done(false);
    throw err;
  }
}

export const timed = task;

export function box(lines: string[], paint: Paint = colors.fire) {
  const width = Math.max(...lines.map(visible)) + 4;
  const top = paint(`╭${"─".repeat(width)}╮`);
  const bottom = paint(`╰${"─".repeat(width)}╯`);
  const body = lines.map(
    (l) => `${paint("│")}  ${l}${" ".repeat(width - visible(l) - 2)}${paint("│")}`
  );
  console.log([top, ...body, bottom].map((l) => `  ${l}`).join("\n"));
}

export function table(rows: string[][], headers: string[]) {
  const all = [headers, ...rows];
  const widths = headers.map((_, i) => Math.max(...all.map((r) => visible(r[i] ?? ""))) + 2);
  const pad = (cell: string, i: number) => cell + " ".repeat(widths[i] - visible(cell));

  console.log("  " + headers.map((h, i) => colors.fire(colors.bold(pad(h, i)))).join("").trimEnd());
  console.log("  " + colors.gray("─".repeat(widths.reduce((a, b) => a + b, 0))));
  for (const row of rows) {
    console.log("  " + row.map((c, i) => pad(c, i)).join("").trimEnd());
  }
}

export function banner(version: string) {
  const title = gradient("◆ KILN", [255, 122, 69], [167, 139, 250]);
  console.log(`\n  ${title} ${colors.gray(`v${version}`)}  ${colors.dim("ssr framework")}\n`);
}
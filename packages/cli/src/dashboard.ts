import path from "node:path";
import { scanApi, scanRoutes } from "@kiln-js/core/scan";
import type { CacheStats } from "@kiln-js/vite-plugin";
import { paths } from "./paths";

interface RequestEntry {
    at: number;
    method: string;
    path: string;
    status: number;
    ms: number;
}

interface ErrorEntry {
    at: number;
    method: string;
    path: string;
    message: string;
}

// Holds the data the dashboard shows. Only the dev server creates one.
export class DevStats {
    readonly startedAt = Date.now();
    private requests: RequestEntry[] = [];
    private errors: ErrorEntry[] = [];
    private total = 0;
    private failed = 0;

    recordRequest(entry: Omit<RequestEntry, "at">) {
        this.total++;
        if (entry.status >= 500) this.failed++;
        this.requests.unshift({ ...entry, at: Date.now() });
        if (this.requests.length > 100) this.requests.length = 100;
    }

    recordError(entry: Omit<ErrorEntry, "at">) {
        this.errors.unshift({ ...entry, at: Date.now() });
        if (this.errors.length > 20) this.errors.length = 20;
    }

    snapshot() {
        return {
            startedAt: this.startedAt,
            total: this.total,
            failed: this.failed,
            requests: this.requests,
            errors: this.errors,
        };
    }
}

const esc = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const time = (ms: number) => new Date(ms).toLocaleTimeString();
const rel = (file: string) => path.relative(paths.root, file).replace(/\\/g, "/");

function routeRows(): string {
    try {
        const pages = scanRoutes(paths.pagesDir).map(
            (r) => `<tr><td><code>${esc(r.pattern)}</code></td><td>${esc(r.mode)}</td><td>${esc(rel(r.file))}</td></tr>`
        );
        const apis = scanApi(paths.apiDir).map(
            (r) => `<tr><td><code>${esc(r.pattern)}</code></td><td>api</td><td>${esc(rel(r.file))}</td></tr>`
        );
        return [...pages, ...apis].join("") || `<tr><td colspan="3">No routes</td></tr>`;
    } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return `<tr><td colspan="3">${esc(message)}</td></tr>`;
    }
}

const CSS = `
:root { color-scheme: dark; --bg:#0e1116; --panel:#161b22; --line:#262d38; --text:#e6edf3; --muted:#8b949e; --ok:#3fb950; --warn:#d29922; --bad:#f85149; --link:#79c0ff; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--text); font: 14px/1.5 ui-sans-serif, system-ui, sans-serif; }
header { display: flex; gap: 16px; align-items: baseline; padding: 16px 24px; border-bottom: 1px solid var(--line); background: var(--panel); }
header h1 { margin: 0; font-size: 16px; }
header span { color: var(--muted); font-size: 13px; }
main { padding: 20px 24px 48px; display: grid; gap: 16px; max-width: 1200px; margin: 0 auto; }
.grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
.stat { background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 14px 16px; }
.stat b { display: block; font-size: 22px; margin-top: 4px; }
section { background: var(--panel); border: 1px solid var(--line); border-radius: 8px; overflow: hidden; }
section h2 { margin: 0; font-size: 13px; padding: 10px 14px; border-bottom: 1px solid var(--line); color: var(--muted); text-transform: uppercase; letter-spacing: .06em; }
table { width: 100%; border-collapse: collapse; font-size: 13px; }
th, td { text-align: left; padding: 7px 14px; border-bottom: 1px solid var(--line); }
th { color: var(--muted); font-weight: 500; }
code { font: 13px ui-monospace, Consolas, monospace; color: var(--link); }
.s2 { color: var(--ok); } .s3 { color: var(--link); } .s4 { color: var(--warn); } .s5 { color: var(--bad); }
.err { padding: 10px 14px; border-bottom: 1px solid var(--line); }
.err pre { margin: 6px 0 0; white-space: pre-wrap; color: var(--bad); font: 12px ui-monospace, Consolas, monospace; }
.empty { padding: 14px; color: var(--muted); }
@media (max-width: 800px) { .grid { grid-template-columns: repeat(2, 1fr); } }
`;

export function renderDashboard(stats: DevStats, cache: CacheStats, pathname: string): string {
    const snap = stats.snapshot();
    const uptime = Math.floor((Date.now() - snap.startedAt) / 1000);
    const lookups = cache.hits + cache.misses;
    const hitRate = lookups === 0 ? 0 : Math.round((cache.hits / lookups) * 100);

    const requests = snap.requests.length
        ? snap.requests
            .map(
                (r) => `<tr>
            <td>${time(r.at)}</td><td>${esc(r.method)}</td><td><code>${esc(r.path)}</code></td>
            <td class="s${Math.floor(r.status / 100)}">${r.status}</td><td>${r.ms.toFixed(0)} ms</td>
          </tr>`
            )
            .join("")
        : `<tr><td colspan="5" class="empty">No requests yet. Open a page in the browser.</td></tr>`;

    const errors = snap.errors.length
        ? snap.errors
            .map(
                (e) => `<div class="err">
            <div>${time(e.at)} · ${esc(e.method)} <code>${esc(e.path)}</code></div>
            <pre>${esc(e.message)}</pre>
          </div>`
            )
            .join("")
        : `<div class="empty">No errors</div>`;

    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta http-equiv="refresh" content="2" />
<title>Kiln dashboard</title>
<style>${CSS}</style>
</head>
<body>
<header>
  <h1>Kiln dashboard</h1>
  <span>development only · ${esc(pathname)} · up ${uptime}s</span>
</header>
<main>
  <div class="grid">
    <div class="stat">Requests<b>${snap.total}</b></div>
    <div class="stat">Failed (5xx)<b>${snap.failed}</b></div>
    <div class="stat">Cache hit rate<b>${hitRate}%</b></div>
    <div class="stat">Cache invalidations<b>${cache.invalidations}</b></div>
  </div>

  <section>
    <h2>Routes</h2>
    <table><thead><tr><th>Pattern</th><th>Mode</th><th>File</th></tr></thead><tbody>${routeRows()}</tbody></table>
  </section>

  <section>
    <h2>Recent requests</h2>
    <table><thead><tr><th>Time</th><th>Method</th><th>Path</th><th>Status</th><th>Duration</th></tr></thead><tbody>${requests}</tbody></table>
  </section>

  <section>
    <h2>Recent errors</h2>
    ${errors}
  </section>
</main>
</body>
</html>`;
}
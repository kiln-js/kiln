import path from "node:path";
import { scanApi, scanRoutes } from "@kiln-js/core/scan";
import type { CacheStats } from "@kiln-js/vite-plugin";
import { paths } from "./paths";
import { devTokens, kilnMark } from "./devtheme";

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

const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour12: false });
const rel = (file: string) => path.relative(paths.root, file).replace(/\\/g, "/");

const CSS = `
${devTokens(":root")}
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body { margin: 0; background: var(--bg); color: var(--text); font: 14px/1.55 var(--sans); }
code, .mono { font-family: var(--mono); font-size: 13px; }
.wrap { max-width: 1040px; margin: 0 auto; padding: 0 var(--s5) var(--s7); }
.top { display: flex; align-items: center; justify-content: space-between; gap: var(--s4); padding: var(--s4) 0;
  border-bottom: 1px solid var(--rule); }
.brandrow { display: flex; align-items: center; gap: var(--s3); }
h1 { margin: 0; display: inline-flex; align-items: center; gap: var(--s2); font-size: 15px; font-weight: 650; letter-spacing: -0.01em; }
.env { font: 600 11px/1 var(--mono); letter-spacing: 0.09em; text-transform: uppercase; color: var(--muted);
  padding: 4px 6px; border: 1px solid var(--rule); border-radius: var(--r-sm); }
.live { font: 12px/1 var(--mono); color: var(--faint); font-variant-numeric: tabular-nums; }
.summary { display: grid; grid-template-columns: repeat(4, 1fr); margin: var(--s6) 0 0; border-top: 1px solid var(--rule); }
.summary > div { padding: var(--s4) var(--s4) var(--s4) 0; }
.summary > div + div { padding-left: var(--s4); border-left: 1px solid var(--rule-soft); }
.summary dt { font: 600 11px/1 var(--mono); letter-spacing: 0.09em; text-transform: uppercase; color: var(--muted); }
.summary dd { margin: var(--s3) 0 0; font-size: 30px; line-height: 1; font-weight: 600; letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums; }
.summary dd.bad { color: var(--ember-text); }
section { margin-top: var(--s6); }
h2 { display: flex; align-items: baseline; gap: var(--s2); margin: 0 0 var(--s2); font: 600 11px/1 var(--mono);
  letter-spacing: 0.09em; text-transform: uppercase; color: var(--muted); }
h2 .n { font-weight: 500; letter-spacing: 0; text-transform: none; color: var(--faint); }
.table { overflow-x: auto; border-top: 1px solid var(--rule); }
table { width: 100%; border-collapse: collapse; font-size: 13px; }
th { text-align: left; padding: var(--s2) var(--s3) var(--s2) 0; font: 600 11px/1.2 var(--mono); letter-spacing: 0.06em;
  text-transform: uppercase; color: var(--muted); border-bottom: 1px solid var(--rule-soft); white-space: nowrap; }
td { padding: 9px var(--s3) 9px 0; border-bottom: 1px solid var(--rule-soft); vertical-align: baseline; white-space: nowrap;
  font-variant-numeric: tabular-nums; color: var(--muted); }
td.path { color: var(--text); }
td.route { color: var(--text); font-family: var(--mono); font-size: 13px; }
td.file { font-family: var(--mono); font-size: 13px; }
td.num { text-align: right; padding-right: 0; }
th.num { text-align: right; padding-right: 0; }
.s2 { color: var(--ok); } .s3 { color: var(--info); } .s4 { color: var(--warn); } .s5 { color: var(--ember-text); }
.mode { display: inline-block; font: 12px/1 var(--mono); color: var(--muted); }
.empty { padding: var(--s4) 0; color: var(--muted); }
.empty code { color: var(--text); }
.error { padding: var(--s3) 0; border-bottom: 1px solid var(--rule-soft); }
.error .when { font: 12px/1.4 var(--mono); color: var(--faint); font-variant-numeric: tabular-nums; }
.error .what { margin: var(--s1) 0 0; font: 13px/1.5 var(--mono); color: var(--ember-text); white-space: pre-wrap; overflow-wrap: anywhere; }
.error .where { font: 13px/1.5 var(--mono); color: var(--muted); }
@media (max-width: 720px) {
  .wrap { padding: 0 var(--s4) var(--s6); }
  .summary { grid-template-columns: repeat(2, 1fr); }
  .summary > div:nth-child(odd) { border-left: 0; padding-left: 0; }
  .summary > div:nth-child(even) { padding-left: var(--s4); }
  .summary > div:nth-child(n + 3) { border-top: 1px solid var(--rule-soft); }
}
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { transition: none !important; animation: none !important; } }
`;

// Refreshes the content in place every two seconds, and only while the tab is visible.
// Full-page reloads would reset scroll position and flash the page.
const SCRIPT = `
(function () {
  var app = document.getElementById("app");
  function refresh() {
    if (document.hidden) return;
    fetch(location.pathname + "?fragment=1", { headers: { accept: "text/html" } })
      .then(function (res) { return res.ok ? res.text() : Promise.reject(new Error(String(res.status))); })
      .then(function (html) { app.innerHTML = html; })
      .catch(function () { /* keep the last good view */ });
  }
  setInterval(refresh, 2000);
})();
`;

function routeRows(): string {
  try {
    const pages = scanRoutes(paths.pagesDir).map(
      (r) => `<tr><td class="route">${esc(r.pattern)}</td><td><span class="mode">${esc(r.mode)}</span></td><td class="file">${esc(rel(r.file))}</td></tr>`
    );
    const apis = scanApi(paths.apiDir).map(
      (r) => `<tr><td class="route">${esc(r.pattern)}</td><td><span class="mode">api</span></td><td class="file">${esc(rel(r.file))}</td></tr>`
    );
    return [...pages, ...apis].join("");
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return `<tr><td colspan="3" class="route">${esc(message)}</td></tr>`;
  }
}

function content(stats: DevStats, cache: CacheStats): string {
  const snap = stats.snapshot();
  const uptime = Math.floor((Date.now() - snap.startedAt) / 1000);
  const lookups = cache.hits + cache.misses;
  const hitRate = lookups === 0 ? "–" : `${Math.round((cache.hits / lookups) * 100)}%`;
  const routes = routeRows();
  const routeCount = routes ? (routes.match(/<tr>/g) ?? []).length : 0;

  const requests = snap.requests.length
    ? snap.requests
      .map(
        (r) => `<tr><td>${clock(r.at)}</td><td>${esc(r.method)}</td><td class="path">${esc(r.path)}</td>` +
          `<td class="s${Math.floor(r.status / 100)} num">${r.status}</td><td class="num">${r.ms.toFixed(0)} ms</td></tr>`
      )
      .join("")
    : `<tr><td colspan="5" class="empty">No requests yet. Open a page in the browser and it will appear here.</td></tr>`;

  const errors = snap.errors.length
    ? snap.errors
      .map(
        (e) => `<div class="error"><div class="when">${clock(e.at)} · ${esc(e.method)} ${esc(e.path)}</div>` +
          `<p class="what">${esc(e.message)}</p></div>`
      )
      .join("")
    : `<p class="empty">No errors this session.</p>`;

  return `<header class="top">
  <div class="brandrow">
    <h1>${kilnMark(18)}Kiln</h1>
    <span class="env">development</span>
  </div>
  <span class="live">up ${uptime}s · updated ${clock(Date.now())}</span>
</header>

<dl class="summary">
  <div><dt>Requests</dt><dd>${snap.total}</dd></div>
  <div><dt>Failed</dt><dd class="${snap.failed > 0 ? "bad" : ""}">${snap.failed}</dd></div>
  <div><dt>Cache hits</dt><dd>${hitRate}</dd></div>
  <div><dt>Invalidations</dt><dd>${cache.invalidations}</dd></div>
</dl>

<section>
  <h2>Routes <span class="n">${routeCount}</span></h2>
  <div class="table"><table>
    <thead><tr><th>Pattern</th><th>Mode</th><th>File</th></tr></thead>
    <tbody>${routes || `<tr><td colspan="3" class="empty">No routes. Add a file under <code>app/pages</code>.</td></tr>`}</tbody>
  </table></div>
</section>

<section>
  <h2>Recent requests <span class="n">${snap.requests.length}</span></h2>
  <div class="table"><table>
    <thead><tr><th>Time</th><th>Method</th><th>Path</th><th class="num">Status</th><th class="num">Duration</th></tr></thead>
    <tbody>${requests}</tbody>
  </table></div>
</section>

<section>
  <h2>Errors <span class="n">${snap.errors.length}</span></h2>
  ${errors}
</section>`;
}

// `fragment` returns only the content that refreshes in place.
export function renderDashboard(stats: DevStats, cache: CacheStats, fragment = false): string {
  const body = `<div class="wrap" id="app">${content(stats, cache)}</div>`;
  if (fragment) return body;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="color-scheme" content="dark light" />
<title>Kiln dashboard</title>
<style>${CSS}</style>
</head>
<body>
${body}
<script>${SCRIPT}</script>
</body>
</html>`;
}

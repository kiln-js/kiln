// packages/core/src/scan.ts
import fs from "node:fs";
import path from "node:path";

export type RenderMode = "universal" | "server" | "client";
export type Segment =
  | { type: "static"; value: string }
  | { type: "param"; name: string }
  | { type: "splat"; name: string };

export interface RouteRecord {
  file: string;
  pattern: string;
  mode: RenderMode;
  segments: Segment[];
  layouts: string[];
}

export interface SpecialRecord {
  file: string;
  pattern: string;   // folder URL + "/*rest", so it covers every URL under that folder
  layouts: string[];
}

export interface ApiRouteRecord {
  file: string;
  pattern: string;
  segments: Segment[];
}

// Pages can be components or Markdown. API routes are code only.
const PAGE_EXT_RE = /\.(tsx|jsx|ts|js|md)$/;
const API_EXT_RE = /\.(tsx|jsx|ts|js)$/;
const MODE_RE = /\.(server|client)$/;
const GROUP_RE = /^\(.+\)$/;
const LAYOUT_EXTS = ["tsx", "jsx", "ts", "js"];

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

function toSegment(part: string): Segment {
  const splat = part.match(/^\[\.\.\.(\w+)\]$/);
  if (splat) return { type: "splat", name: splat[1] };
  const param = part.match(/^\[(\w+)\]$/);
  if (param) return { type: "param", name: param[1] };
  return { type: "static", value: part };
}

// "(group)" folders affect layouts but never the URL. "index" maps to its folder.
function urlParts(name: string): string[] {
  return name.split("/").filter((p) => p !== "index" && !GROUP_RE.test(p));
}

function toPattern(segments: Segment[]): string {
  return (
    "/" +
    segments
      .map((s) => (s.type === "static" ? s.value : s.type === "param" ? `:${s.name}` : `*${s.name}`))
      .join("/")
  );
}

// Layouts apply to .tsx pages and .md pages alike, from the root down to the page's folder.
function findLayouts(pagesDir: string, relFile: string): string[] {
  const dirs = relFile.split("/").slice(0, -1);
  const found: string[] = [];
  for (let i = 0; i <= dirs.length; i++) {
    const dir = path.join(pagesDir, ...dirs.slice(0, i));
    for (const ext of LAYOUT_EXTS) {
      const file = path.join(dir, `_layout.${ext}`);
      if (fs.existsSync(file)) {
        found.push(file);
        break;
      }
    }
  }
  return found;
}

const rank = (s: Segment) => (s.type === "static" ? 0 : s.type === "param" ? 1 : 2);

function compareRoutes(a: { segments: Segment[] }, b: { segments: Segment[] }): number {
  const n = Math.max(a.segments.length, b.segments.length);
  for (let i = 0; i < n; i++) {
    const sa = a.segments[i];
    const sb = b.segments[i];
    if (!sa) return 1;
    if (!sb) return -1;
    const d = rank(sa) - rank(sb);
    if (d !== 0) return d;
  }
  return 0;
}

export type SpecialFileType =
  | "_error"
  | "error"
  | "_not-found"
  | "not-found"
  | "_global-error"
  | "global-error";

const SPECIAL_BASENAMES = new Set([
  "error",
  "_error",
  "not-found",
  "_not-found",
  "global-error",
  "_global-error",
  "middleware",
  "_middleware",
]);

function matchesSpecialName(baseWithoutExt: string, name: SpecialFileType): boolean {
  const normalizedTarget = name.replace(/^_/, "");
  const normalizedBase = baseWithoutExt.replace(MODE_RE, "").replace(/^_/, "");
  return normalizedBase === normalizedTarget;
}

export function scanSpecials(pagesDir: string, name: SpecialFileType): SpecialRecord[] {
  if (!fs.existsSync(pagesDir)) return [];
  const found: (SpecialRecord & { segments: Segment[] })[] = [];

  for (const file of walk(pagesDir)) {
    const base = path.basename(file);
    if (!PAGE_EXT_RE.test(base)) continue;
    const baseWithoutExt = base.replace(PAGE_EXT_RE, "");
    if (!matchesSpecialName(baseWithoutExt, name)) continue;

    const dir = path.relative(pagesDir, path.dirname(file)).replace(/\\/g, "/");
    const segments = (dir === "" ? [] : dir.split("/"))
      .filter((p) => !GROUP_RE.test(p))
      .map(toSegment);
    const folder = segments.length ? toPattern(segments) : "";
    const rel = path.relative(pagesDir, file).replace(/\\/g, "/");

    found.push({
      file,
      pattern: `${folder}/*rest`,
      layouts: findLayouts(pagesDir, rel),
      segments: [...segments, { type: "splat", name: "rest" }],
    });
  }

  return found.sort(compareRoutes).map(({ file, pattern, layouts }) => ({ file, pattern, layouts }));
}

export function scanMiddleware(appDir: string): string | null {
  if (!fs.existsSync(appDir)) return null;
  for (const ext of LAYOUT_EXTS) {
    for (const candidate of [`middleware.${ext}`, `_middleware.${ext}`]) {
      const full = path.join(appDir, candidate);
      if (fs.existsSync(full)) return full;
    }
  }
  return null;
}

export function scanRoutes(pagesDir: string): RouteRecord[] {
  const byPattern = new Map<string, string>();
  const routes: RouteRecord[] = [];

  for (const file of walk(pagesDir)) {
    if (!PAGE_EXT_RE.test(file)) continue;

    const rel = path.relative(pagesDir, file).replace(/\\/g, "/");
    const name = rel.replace(PAGE_EXT_RE, "");
    const baseName = path.basename(name).replace(MODE_RE, "");
    if (baseName.startsWith("_") || SPECIAL_BASENAMES.has(baseName)) continue;

    const mode = (name.match(MODE_RE)?.[1] ?? "universal") as RenderMode;
    const segments = urlParts(name.replace(MODE_RE, "")).map(toSegment);
    const pattern = toPattern(segments);

    const existing = byPattern.get(pattern);
    if (existing) {
      throw new Error(`Route conflict: ${rel} and ${existing} both map to ${pattern}`);
    }
    byPattern.set(pattern, rel);

    routes.push({ file, pattern, mode, segments, layouts: findLayouts(pagesDir, rel) });
  }

  return routes.sort(compareRoutes);
}

// app/api/users/[id].ts becomes /api/users/:id
export function scanApi(apiDir: string): ApiRouteRecord[] {
  if (!fs.existsSync(apiDir)) return [];
  const seen = new Map<string, string>();
  const routes: ApiRouteRecord[] = [];

  for (const file of walk(apiDir)) {
    if (!API_EXT_RE.test(file)) continue;

    const rel = path.relative(apiDir, file).replace(/\\/g, "/");
    const name = rel.replace(API_EXT_RE, "");
    if (path.basename(name).startsWith("_")) continue;

    const segments: Segment[] = [{ type: "static", value: "api" }, ...urlParts(name).map(toSegment)];
    const pattern = toPattern(segments);

    const prev = seen.get(pattern);
    if (prev) throw new Error(`API route conflict: ${rel} and ${prev} both map to ${pattern}`);
    seen.set(pattern, rel);

    routes.push({ file, pattern, segments });
  }

  return routes.sort(compareRoutes);
}
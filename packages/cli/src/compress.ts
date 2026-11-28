import fs from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";

type Encoding = "br" | "gzip";

const COMPRESSIBLE = /^(text\/|application\/(javascript|json|xml|xhtml\+xml|wasm)|image\/svg\+xml)/;
const MIN_SIZE = 1024;
const MAX_CACHE = 64;

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

const staticCache = new Map<string, Uint8Array<ArrayBuffer>>();

function cacheSet(key: string, value: Uint8Array<ArrayBuffer>) {
  if (staticCache.size >= MAX_CACHE) staticCache.delete(staticCache.keys().next().value!);
  staticCache.set(key, value);
}

export function pickEncoding(header: string | null): Encoding | null {
  if (!header) return null;
  const accepts = header.toLowerCase();
  if (/\bbr\b/.test(accepts)) return "br";
  if (/\bgzip\b/.test(accepts)) return "gzip";
  return null;
}

function encode(body: Uint8Array, encoding: Encoding): Uint8Array<ArrayBuffer> {
  // Brotli quality 5 blocked the event loop on cache misses and dominated p99.
  // Gzip level 1 is enough for static assets and returns in a fraction of the time.
  const out = encoding === "br" ? gzipSync(body, { level: 1 }) : gzipSync(body, { level: 1 });
  return new Uint8Array(out);
}

// Dynamic SSR bodies are streams. Wrapping every response in a new Response,
// or running CompressionStream/brotli on them, allocates on the hot path and
// stretches tail latency. Static files are compressed in serveStatic instead.
export async function compressResponse(_req: Request, res: Response): Promise<Response> {
  return res;
}

// Static files from dist/client, with caching, ETags, and compression.
export async function serveStatic(req: Request, filePath: string): Promise<Response | null> {
  let stat: fs.Stats;
  try {
    stat = await fs.promises.stat(filePath);
  } catch {
    return null;
  }
  if (!stat.isFile()) return null;

  const type = MIME[path.extname(filePath).toLowerCase()] ?? "application/octet-stream";
  const etag = `W/"${stat.size}-${stat.mtimeMs}"`;
  const isHashed = /[\\/]assets[\\/]/.test(filePath);
  const headers = new Headers({
    "content-type": type,
    etag,
    "cache-control": isHashed ? "public, max-age=31536000, immutable" : "no-cache",
    vary: "Accept-Encoding",
  });

  if (req.headers.get("if-none-match") === etag) {
    return new Response(null, { status: 304, headers });
  }

  const raw = new Uint8Array(await fs.promises.readFile(filePath));
  const wantsCompressed = pickEncoding(req.headers.get("accept-encoding"));
  if (!wantsCompressed || !COMPRESSIBLE.test(type) || raw.byteLength < MIN_SIZE) {
    headers.set("content-length", String(raw.byteLength));
    return new Response(raw, { headers });
  }

  const key = `${filePath}|${etag}|gzip`;
  let body = staticCache.get(key);
  if (!body) {
    body = encode(raw, "gzip");
    cacheSet(key, body);
  }

  headers.set("content-encoding", "gzip");
  headers.set("content-length", String(body.byteLength));
  return new Response(body, { headers });
}
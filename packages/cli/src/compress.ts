import fs from "node:fs";
import path from "node:path";
import { brotliCompressSync, gzipSync, constants } from "node:zlib";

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
  const out =
    encoding === "br"
      ? brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } })
      : gzipSync(body, { level: 6 });
  return new Uint8Array(out);
}

// Dynamic responses. Streamed bodies (SSR streaming) are compressed while they flow,
// so the browser still gets the shell early. Streams use gzip because they can't be measured first.
export async function compressResponse(req: Request, res: Response): Promise<Response> {
  const headers = new Headers(res.headers);
  headers.append("vary", "Accept-Encoding");

  const accept = req.headers.get("accept-encoding");
  const type = headers.get("content-type") ?? "";
  const skip =
    !res.body ||
    req.method === "HEAD" ||
    headers.has("content-encoding") ||
    !COMPRESSIBLE.test(type) ||
    !pickEncoding(accept);

  if (skip || !res.body) return new Response(res.body, { status: res.status, headers });

  if (!(accept ?? "").toLowerCase().includes("gzip")) {
    // Brotli needs the whole body, which would stop streaming. Send it uncompressed instead.
    return new Response(res.body, { status: res.status, headers });
  }

  headers.delete("content-length");
  headers.set("content-encoding", "gzip");
  const gzipped = res.body.pipeThrough(new CompressionStream("gzip"));
  return new Response(gzipped, { status: res.status, headers });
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
  const encoding = pickEncoding(req.headers.get("accept-encoding"));
  if (!encoding || !COMPRESSIBLE.test(type) || raw.byteLength < MIN_SIZE) {
    headers.set("content-length", String(raw.byteLength));
    return new Response(raw, { headers });
  }

  const key = `${filePath}|${etag}|${encoding}`;
  let body = staticCache.get(key);
  if (!body) {
    body = encode(raw, encoding);
    cacheSet(key, body);
  }

  headers.set("content-encoding", encoding);
  headers.set("content-length", String(body.byteLength));
  return new Response(body, { headers });
}
import { brotliCompressSync, gzipSync, constants } from "node:zlib";

type Encoding = "br" | "gzip";

const COMPRESSIBLE = /^(text\/|application\/(javascript|json|xml|xhtml\+xml|wasm)|image\/svg\+xml)/;
const MIN_SIZE = 1024;
const MAX_CACHE = 64;

const staticCache = new Map<string, Uint8Array<ArrayBuffer>>();

function cacheSet(key: string, value: Uint8Array<ArrayBuffer>) {
  if (staticCache.size >= MAX_CACHE) {
    staticCache.delete(staticCache.keys().next().value!);
  }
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

// Compresses a dynamic response, such as SSR HTML or JSON.
export async function compressResponse(req: Request, res: Response): Promise<Response> {
  const headers = new Headers(res.headers);
  headers.append("vary", "Accept-Encoding");

  const encoding = pickEncoding(req.headers.get("accept-encoding"));
  const type = headers.get("content-type") ?? "";
  if (!encoding || !COMPRESSIBLE.test(type) || headers.has("content-encoding") || !res.body) {
    return new Response(res.body, { status: res.status, headers });
  }

  const raw = new Uint8Array(await res.arrayBuffer());
  if (raw.byteLength < MIN_SIZE) return new Response(raw, { status: res.status, headers });

  const out = encode(raw, encoding);
  headers.set("content-encoding", encoding);
  headers.set("content-length", String(out.byteLength));
  return new Response(out, { status: res.status, headers });
}

// Serves a file from dist/client with caching, ETags, and compression.
export async function serveStatic(req: Request, filePath: string): Promise<Response | null> {
  const file = Bun.file(filePath);
  if (!(await file.exists())) return null;

  const etag = `W/"${file.size}-${file.lastModified}"`;
  const isHashed = /[\\/]assets[\\/]/.test(filePath);
  const headers = new Headers({
    "content-type": file.type,
    etag,
    "cache-control": isHashed ? "public, max-age=31536000, immutable" : "no-cache",
    vary: "Accept-Encoding",
  });

  if (req.headers.get("if-none-match") === etag) {
    return new Response(null, { status: 304, headers });
  }

  const encoding = pickEncoding(req.headers.get("accept-encoding"));
  if (!encoding || !COMPRESSIBLE.test(file.type) || file.size < MIN_SIZE) {
    return new Response(file, { headers });
  }

  const key = `${filePath}|${etag}|${encoding}`;
  let body = staticCache.get(key);
  if (!body) {
    body = encode(new Uint8Array(await file.arrayBuffer()), encoding);
    cacheSet(key, body);
  }

  headers.set("content-encoding", encoding);
  headers.set("content-length", String(body.byteLength));
  return new Response(body, { headers });
}
import fs from "node:fs";
import path from "node:path";

export interface NodeAdapterOptions {
  root: string;
  clientOut: string;
  serverOut: string;
  clientRel: string;
  port?: number;
}

interface ManifestEntry {
  file: string;
  css?: string[];
}

// Writes dist/node/server.mjs. Run it with `node dist/node/server.mjs`.
// The file serves hashed assets from dist/client and SSR from dist/server,
// and reads .kiln/kiln.config.cjs for the default port.
export async function adaptNode(opts: NodeAdapterOptions): Promise<void> {
  const outDir = path.join(opts.root, "dist", "node");
  fs.mkdirSync(outDir, { recursive: true });

  const manifestPath = path.join(opts.clientOut, ".vite", "manifest.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as Record<string, ManifestEntry>;
  const entry = manifest[opts.clientRel];
  if (!entry) throw new Error(`No manifest entry for ${opts.clientRel}`);

  const assets = {
    head: (entry.css ?? []).map((href) => `<link rel="stylesheet" href="/${href}">`).join("\n"),
    entry: `/${entry.file}`,
  };

  const port = opts.port ?? 3000;
  const serverJs = path.relative(outDir, path.join(opts.serverOut, "server.js")).replace(/\\/g, "/");
  const clientRel = path.relative(outDir, opts.clientOut).replace(/\\/g, "/");
  const configRel = path.relative(outDir, path.join(opts.root, ".kiln", "kiln.config.cjs")).replace(/\\/g, "/");

  const source = `import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { pathToFileURL, fileURLToPath } from "node:url";
import { createRequire } from "node:module";

// The server bundle loads React, which picks its production build from
// NODE_ENV. Force it before the first import so a bare
// \`node dist/node/server.mjs\` never runs development React.
process.env.NODE_ENV ??= "production";

const here = path.dirname(fileURLToPath(import.meta.url));
const clientOut = path.resolve(here, ${JSON.stringify(clientRel)});
const require = createRequire(import.meta.url);

function readConfig() {
  try {
    const mod = require(path.resolve(here, ${JSON.stringify(configRel)}));
    return mod.default ?? mod;
  } catch {
    return {};
  }
}

const assets = ${JSON.stringify(assets)};
const { createHandler } = await import(pathToFileURL(path.resolve(here, ${JSON.stringify(serverJs)})).href);
const handler = createHandler(assets);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

const fileCache = new Map();

function serveFile(req, filePath) {
  let stat;
  try { stat = fs.statSync(filePath); } catch { return null; }
  if (!stat.isFile()) return null;
  const type = MIME[path.extname(filePath).toLowerCase()] || "application/octet-stream";
  const etag = 'W/"' + stat.size + "-" + stat.mtimeMs + '"';
  const hashed = filePath.includes(path.sep + "assets" + path.sep);
  const headers = {
    "content-type": type,
    etag,
    "cache-control": hashed ? "public, max-age=31536000, immutable" : "no-cache",
  };
  if (req.headers["if-none-match"] === etag) return { status: 304, headers, body: null };
  const key = filePath + "|" + etag;
  let body = fileCache.get(key);
  if (!body) {
    body = fs.readFileSync(filePath);
    const compressible = /^(text\\/|application\\/(javascript|json)|image\\/svg)/.test(type);
    const accept = String(req.headers["accept-encoding"] || "");
    if (compressible && body.length >= 1024 && /\\bgzip\\b/.test(accept)) {
      body = gzipSync(body, { level: 1 });
      headers["content-encoding"] = "gzip";
      headers["vary"] = "Accept-Encoding";
    }
    if (fileCache.size > 64) fileCache.delete(fileCache.keys().next().value);
    fileCache.set(key, body);
  }
  headers["content-length"] = String(body.length);
  return { status: 200, headers, body };
}

function pathnameOf(url) {
  const q = url.indexOf("?");
  return q === -1 ? url : url.slice(0, q);
}

export function start(port = Number(process.env.PORT || readConfig().server?.port || ${port})) {
  const server = http.createServer(async (req, res) => {
    try {
      const pathname = pathnameOf(req.url || "/");
      if (pathname !== "/" && path.extname(pathname)) {
        let decoded;
        try { decoded = decodeURIComponent(pathname); } catch { res.statusCode = 400; res.end("Bad Request"); return; }
        const filePath = path.join(clientOut, decoded);
        if (filePath.startsWith(clientOut + path.sep)) {
          const file = serveFile(req, filePath);
          if (file) {
            res.statusCode = file.status;
            for (const [k, v] of Object.entries(file.headers)) res.setHeader(k, v);
            res.end(file.body);
            return;
          }
        }
      }
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (v == null) continue;
        for (const item of Array.isArray(v) ? v : [v]) headers.append(k, item);
      }
      const method = req.method || "GET";
      const init = { method, headers };
      if (method !== "GET" && method !== "HEAD") {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        init.body = Buffer.concat(chunks);
        init.duplex = "half";
      }
      const response = await handler(new Request("http://localhost:" + port + (req.url || "/"), init));
      res.statusCode = response.status;
      response.headers.forEach((value, key) => {
        if (key !== "set-cookie") res.setHeader(key, value);
      });
      const cookies = response.headers.getSetCookie?.() ?? [];
      if (cookies.length) res.setHeader("set-cookie", cookies);
      if (!response.body) { res.end(); return; }
      const reader = response.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        res.write(value);
      }
      res.end();
    } catch (err) {
      console.error("[kiln] request failed", err);
      if (!res.headersSent) res.statusCode = 500;
      res.end("Internal Server Error");
    }
  });
  server.keepAliveTimeout = 72000;
  server.on("connection", (socket) => socket.setNoDelay(true));
  server.listen(port, () => {
    console.log("[kiln] node server http://localhost:" + port);
  });
  return server;
}

const invoked = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) start();
`;

  fs.writeFileSync(path.join(outDir, "server.mjs"), source);
}

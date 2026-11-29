import fs from "node:fs";
import path from "node:path";

export interface BunAdapterOptions {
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

// Writes dist/bun/server.mjs. Run it with `bun dist/bun/server.mjs`.
// Bun.file serves static assets without a manual stat on HTML routes.
export async function adaptBun(opts: BunAdapterOptions): Promise<void> {
  const outDir = path.join(opts.root, "dist", "bun");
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

  const source = `import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { createRequire } from "node:module";

// The server bundle loads React, which picks its production build from
// NODE_ENV. Force it before the first import so a bare
// \`bun dist/bun/server.mjs\` never runs development React.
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

function pathnameOf(url) {
  let start = url.indexOf("/", url.indexOf("://") + 3);
  if (start === -1) start = 0;
  let stop = url.length;
  const q = url.indexOf("?", start);
  const h = url.indexOf("#", start);
  if (q !== -1) stop = q;
  if (h !== -1 && h < stop) stop = h;
  return url.slice(start, stop);
}

function hasExtension(pathname) {
  const lastSlash = pathname.lastIndexOf("/");
  const lastDot = pathname.lastIndexOf(".");
  return lastDot > lastSlash && lastDot < pathname.length - 1;
}

export function start(port = Number(process.env.PORT || readConfig().server?.port || ${port})) {
  return Bun.serve({
    port,
    async fetch(req) {
      // Hot path: one string scan, no URL object, no path.extname regex.
      const pathname = pathnameOf(req.url);
      if (pathname !== "/" && hasExtension(pathname)) {
        let decoded;
        try { decoded = decodeURIComponent(pathname); } catch { return new Response("Bad Request", { status: 400 }); }
        const filePath = path.join(clientOut, decoded);
        if (filePath.startsWith(clientOut + path.sep)) {
          const file = Bun.file(filePath);
          if (await file.exists()) return new Response(file);
        }
      }
      return handler(req);
    },
  });
}

const invoked = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  const server = start();
  console.log("[kiln] bun server http://localhost:" + server.port);
}
`;

  fs.writeFileSync(path.join(outDir, "server.mjs"), source);
}

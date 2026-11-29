import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import type { KilnAssets } from "@kiln-js/server";
import { paths } from "./paths";
import { resolveEntries } from "./entries";
import { loadEnvFiles } from "./env";
import { log, box, colors, formatDuration } from "./log";
import { printError, renderProdError } from "./errors";
import { compressResponse, serveStatic } from "./compress";
import { runtime, serve } from "./runtime";

interface ServerEntry {
  createHandler: (assets: KilnAssets) => (request: Request) => Promise<Response>;
}

// Hot-path helpers: reading the pathname out of the URL string avoids a
// `new URL` allocation per request, and the extension check mirrors
// path.extname() without importing path internals.
function pathnameOf(url: string): string {
  let start = url.indexOf("/", url.indexOf("://") + 3);
  if (start === -1) start = 0;
  let stop = url.length;
  const q = url.indexOf("?", start);
  const h = url.indexOf("#", start);
  if (q !== -1) stop = q;
  if (h !== -1 && h < stop) stop = h;
  return url.slice(start, stop);
}

function pathHasExtension(pathname: string): boolean {
  const lastSlash = pathname.lastIndexOf("/");
  const lastDot = pathname.lastIndexOf(".");
  return lastDot > lastSlash && lastDot < pathname.length - 1;
}

function safeDecode(p: string): string | null {
  try {
    return decodeURIComponent(p);
  } catch {
    return null;
  }
}

export async function runStart(port: number, accessLog?: boolean) {
  const startedAt = performance.now();
  loadEnvFiles("production");
  // The server bundle loads React and react-dom, which pick their production
  // build from NODE_ENV. Nothing used to set it, so a bare `kiln start` ran
  // development React: dev-only checks made every render roughly twice as
  // slow, and the extra closures showed up in GC-driven latency spikes.
  process.env.NODE_ENV ??= "production";

  const { clientRel } = resolveEntries();
  const manifest = JSON.parse(fs.readFileSync(path.join(paths.clientOut, ".vite", "manifest.json"), "utf8"));
  const entry = manifest[clientRel];
  if (!entry) throw new Error(`No manifest entry for ${clientRel}. Run "kiln build" first.`);

  const assets: KilnAssets = {
    head: (entry.css ?? []).map((href: string) => `<link rel="stylesheet" href="/${href}">`).join("\n"),
    entry: `/${entry.file}`,
  };

  const serverEntry = (await import(pathToFileURL(path.join(paths.serverOut, "server.js")).href)) as ServerEntry;
  const handler = serverEntry.createHandler(assets);

  // Request logging writes a styled console line per request. On a terminal
  // that costs more than rendering the page and stalls the event loop, which
  // showed up as p99 spikes; piped output (systemd, Docker, benchmarks)
  // usually goes nowhere useful. It is on for humans at a terminal, off
  // otherwise, and the --access-log flag overrides both.
  const showRequests = accessLog ?? (process.stdout.isTTY === true);

  const server = serve(port, async (req) => {
    // Hot path: parse the pathname once, no URL object, no request id, and
    // no performance.now() pair unless a log line will be written.
    const pathname = pathnameOf(req.url);
    const started = showRequests ? performance.now() : 0;

    try {
      if (pathname !== "/" && pathHasExtension(pathname)) {
        const decoded = safeDecode(pathname);
        if (decoded === null) return new Response("Bad Request", { status: 400 });
        // Only look on disk when the URL looks like a file. Page routes used to
        // stat() and miss on every request, which jittered latency under load.
        const filePath = path.join(paths.clientOut, decoded);
        if (filePath.startsWith(paths.clientOut + path.sep)) {
          const asset = await serveStatic(req, filePath);
          if (asset) return asset;
        }
      }

      const res = await handler(req);
      if (showRequests) log.request(req.method, pathname, res.status, formatDuration(performance.now() - started));
      return res;
    } catch (err) {
      // The request id is only needed on the error path, not on every request.
      const requestId = randomUUID().slice(0, 8);
      log.error(`${req.method} ${pathname} 500 ${formatDuration(performance.now() - started)} [${requestId}]`);
      printError(err, `${req.method} ${pathname} [${requestId}]`);

      if (pathname.startsWith("/api/")) {
        return Response.json({ error: "Internal Server Error", requestId }, { status: 500 });
      }
      return new Response(renderProdError(requestId), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  });

  const shutdown = () => {
    log.info("Shutting down");
    server.stop();
    process.exit(0);
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);

  box(
    [
      colors.bold("Kiln production server"),
      `${colors.sky(`http://localhost:${port}`)}  ${colors.gray(`${runtime} · ready in ${formatDuration(performance.now() - startedAt)}`)}`,
    ],
    colors.mint
  );
}
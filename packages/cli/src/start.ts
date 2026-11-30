import path from "node:path";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import { paths } from "./paths";
import { resolveEntries } from "./entries";
import { loadEnvFiles } from "./env";
import { log, box, colors, formatDuration } from "./log";
import { printError, renderProdError } from "./errors";
import { serveStatic } from "./compress";
import { serve, runtime } from "./runtime";
import { readClientAssets } from "./assets";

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
  process.env.NODE_ENV ??= "production";

  const { clientRel } = resolveEntries();
  // Stylesheets become <link> tags and the entry's static imports are preloaded.
  const assets = readClientAssets(paths.clientOut, clientRel);

  const serverEntry = await import(pathToFileURL(path.join(paths.serverOut, "server.js")).href);
  const handler = serverEntry.createHandler(assets);
  const showRequests = accessLog ?? process.stdout.isTTY === true;

  const server = serve(port, async (req: Request) => {
    const pathname = pathnameOf(req.url);
    const started = showRequests ? performance.now() : 0;
    try {
      if (pathname !== "/" && pathHasExtension(pathname)) {
        const decoded = safeDecode(pathname);
        if (decoded === null) return new Response("Bad Request", { status: 400 });
        const filePath = path.join(paths.clientOut, decoded);
        if (filePath.startsWith(paths.clientOut + path.sep)) {
          const asset = await serveStatic(req, filePath);
          if (asset) return asset;
        }
      }
      const res: Response = await handler(req);
      if (showRequests) log.request(req.method, pathname, res.status, formatDuration(performance.now() - started));
      return res;
    } catch (err) {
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

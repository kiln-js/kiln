import path from "node:path";
import { pathToFileURL } from "node:url";
import type { KilnAssets } from "@kiln-js/server";
import { paths } from "./paths";
import { resolveEntries } from "./entries";
import { loadEnvFiles } from "./env";
import { log, box, colors, formatDuration } from "./log";
import { printError, renderProdError } from "./errors";
import { compressResponse, serveStatic } from "./compress";

interface ServerEntry {
  createHandler: (assets: KilnAssets) => (request: Request) => Promise<Response>;
}

interface ManifestEntry {
  file: string;
  css?: string[];
}

export async function runStart(port: number) {
  const startedAt = performance.now();
  loadEnvFiles("production");

  const { clientRel } = resolveEntries();

  const manifest = JSON.parse(
    await Bun.file(path.join(paths.clientOut, ".vite/manifest.json")).text()
  ) as Record<string, ManifestEntry>;
  const entry = manifest[clientRel];
  if (!entry) throw new Error(`No manifest entry for ${clientRel}. Run "kiln build" first.`);

  const assets: KilnAssets = {
    head: (entry.css ?? []).map((href: string) => `<link rel="stylesheet" href="/${href}">`).join("\n"),
    entry: `/${entry.file}`,
  };

  const serverEntry = (await import(
    pathToFileURL(path.join(paths.serverOut, "server.js")).href
  )) as ServerEntry;
  const handler = serverEntry.createHandler(assets);

  const server = Bun.serve({
    port,
    async fetch(req) {
      const started = performance.now();
      const { pathname } = new URL(req.url);
      const requestId = crypto.randomUUID().slice(0, 8);

      try {
        if (pathname !== "/") {
          const filePath = path.join(paths.clientOut, decodeURIComponent(pathname));
          if (filePath.startsWith(paths.clientOut + path.sep)) {
            const asset = await serveStatic(req, filePath);
            if (asset) return asset;
          }
        }

        const res = await compressResponse(req, await handler(req));
        log.request(req.method, pathname, res.status, formatDuration(performance.now() - started));
        return res;
      } catch (err) {
        log.error(
          `${req.method} ${pathname} 500 ${formatDuration(performance.now() - started)} [${requestId}]`
        );
        printError(err, `${req.method} ${pathname} [${requestId}]`);

        if (pathname.startsWith("/api/")) {
          return Response.json({ error: "Internal Server Error", requestId }, { status: 500 });
        }
        return new Response(renderProdError(requestId), {
          status: 500,
          headers: { "content-type": "text/html; charset=utf-8" },
        });
      }
    },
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
      `${colors.sky(`http://localhost:${port}`)}  ${colors.gray(`ready in ${formatDuration(performance.now() - startedAt)}`)}`,
    ],
    colors.mint
  );
}
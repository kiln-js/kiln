import http, { type IncomingMessage, type ServerResponse } from "node:http";
import { createServer as createViteServer, type ViteDevServer } from "vite";
import { kiln } from "@kiln-js/vite-plugin";
import type { KilnAssets } from "@kiln-js/server";
import { paths } from "./paths";
import { resolveEntries } from "./entries";
import { loadEnvFiles } from "./env";
import { log, box, colors, formatDuration } from "./log";
import { printError, renderDevError } from "./errors";

type Handler = (request: Request) => Promise<Response>;

const toError = (err: unknown) => (err instanceof Error ? err : new Error(String(err)));

function getHandlerFactory(mod: Record<string, unknown>, file: string) {
  const factory = mod.createHandler;
  if (typeof factory !== "function") {
    const exports = Object.keys(mod).join(", ") || "(none)";
    throw new Error(`${file} must export "createHandler(assets)". Found exports: ${exports}`);
  }
  return factory as (assets: KilnAssets) => Handler;
}

async function toWebRequest(req: IncomingMessage, origin: string): Promise<Request> {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    for (const v of Array.isArray(value) ? value : [value]) headers.append(key, v);
  }

  const init: RequestInit = { method: req.method, headers };
  if (req.method !== "GET" && req.method !== "HEAD") {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    init.body = Buffer.concat(chunks);
  }
  return new Request(new URL(req.url ?? "/", origin), init);
}

export async function startDev(port: number) {
  const startedAt = performance.now();
  loadEnvFiles("development");

  const entries = resolveEntries();
  const origin = `http://localhost:${port}`;
  let vite!: ViteDevServer;
  let lastRenderFailed = false;

  async function handleSsr(req: IncomingMessage, res: ServerResponse) {
    const url = req.url ?? "/";
    const pathname = new URL(url, origin).pathname;
    const start = performance.now();

    try {
      const mod = await vite.ssrLoadModule(entries.server);
      const createHandler = getHandlerFactory(mod, entries.server);
      const handler = createHandler({ head: "", entry: `/${entries.clientRel}` });
      const response = await handler(await toWebRequest(req, origin));

      const isHtml = (response.headers.get("content-type") ?? "").includes("text/html");
      const body = isHtml
        ? await vite.transformIndexHtml(url, await response.text())
        : Buffer.from(await response.arrayBuffer());

      res.statusCode = response.status;
      response.headers.forEach((value, key) => {
        if (key !== "content-length") res.setHeader(key, value);
      });
      res.end(body);

      lastRenderFailed = false;
      log.request(req.method ?? "GET", pathname, response.status, formatDuration(performance.now() - start));
    } catch (err) {
      const error = toError(err);
      vite.ssrFixStacktrace(error);
      lastRenderFailed = true;

      log.error(`${req.method} ${pathname} 500 ${formatDuration(performance.now() - start)}`);
      printError(error, `${req.method} ${pathname}`);

      if (pathname.startsWith("/api/")) {
        res.statusCode = 500;
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ error: error.message }));
        return;
      }

      const page = renderDevError(error, { method: req.method ?? "GET", pathname });
      const html = await vite.transformIndexHtml(url, page).catch(() => page);
      res.statusCode = 500;
      res.setHeader("content-type", "text/html; charset=utf-8");
      res.end(html);
    }
  }

  const server = http.createServer((req, res) => {
    vite.middlewares(req, res, () => {
      void handleSsr(req, res);
    });
  });

  vite = await createViteServer({
    root: paths.root,
    appType: "custom",
    plugins: kiln({ pagesDir: paths.pagesDir, apiDir: paths.apiDir }),
    logLevel: "warn",
    server: { middlewareMode: true, hmr: { server } },
  });

  // Server-side changes don't trigger client HMR, so reload the error page
  // once the file that caused it changes.
  vite.watcher.on("change", (file) => {
    const shown = file.replace(paths.root, "").replace(/\\/g, "/");
    log.change(shown);
    if (lastRenderFailed) {
      lastRenderFailed = false;
      setTimeout(() => vite.ws.send({ type: "full-reload" }), 100);
    }
  });

  server.listen(port, () => {
    box(
      [
        colors.bold("Kiln dev server"),
        `${colors.sky(origin)}  ${colors.gray(`ready in ${formatDuration(performance.now() - startedAt)}`)}`,
        colors.dim("press Ctrl+C to stop"),
      ],
      colors.fire
    );
  });

  process.once("SIGINT", async () => {
    log.info("Shutting down");
    await vite.close();
    server.close();
    process.exit(0);
  });
}
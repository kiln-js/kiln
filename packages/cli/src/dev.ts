import fs from "node:fs";
import path from "node:path";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import { createServer as createViteServer, type ViteDevServer } from "vite";
import { kiln, buildCacheStats } from "@kiln-js/vite-plugin";
import type { KilnAssets } from "@kiln-js/server";
import { paths } from "./paths";
import { resolveEntries } from "./entries";
import { loadEnvFiles } from "./env";
import { log, box, colors, formatDuration } from "./log";
import { printError, toOverlayError } from "./errors";
import { blankPage, injectOverlay, overlayPlugin } from "./overlay";
import { assertVersionsMatch } from "./versions";
import { preflightImports } from "./preflight";
import { DevStats, renderDashboard } from "./dashboard";

type Handler = (request: Request) => Promise<Response>;

// ---- Folder and error helpers -------------------------------------------------

function findAppFolders(base: string): string[] {
  try {
    return fs
      .readdirSync(base, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith(".") && e.name !== "node_modules")
      .map((e) => path.join(base, e.name))
      .filter((dir) => fs.existsSync(path.join(dir, "app", "pages")));
  } catch {
    return [];
  }
}

function assertAppFolder(): void {
  const pkgPath = path.join(paths.root, "package.json");
  if (!fs.existsSync(pkgPath)) {
    throw new Error(`No package.json in ${paths.root}. Run kiln dev inside an app folder.`);
  }
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8")) as { workspaces?: unknown };
  if (pkg.workspaces) {
    throw new Error(
      `${paths.root} is a monorepo root, not an app. Run kiln dev inside an app, for example:\n` +
      `  cd examples\\kiln-docs && bun run dev`
    );
  }
  if (!fs.existsSync(paths.pagesDir)) {
    const found = findAppFolders(paths.root);
    const hint =
      found.length > 0
        ? `Found app folder(s) below this one:\n` +
        found.map((d) => `  cd ${path.relative(process.cwd(), d)} && bun run dev`).join("\n")
        : "Create app/pages in this folder, or run kiln dev in your app folder.";
    throw new Error(`No app/pages folder in ${paths.root}.\n${hint}`);
  }
}

function toError(err: unknown): Error {
  if (err instanceof Error) return err;
  if (typeof err === "object" && err !== null) {
    const { message, name } = err as { message?: unknown; name?: unknown };
    const error = new Error(String(message ?? "Unknown error"));
    if (typeof name === "string") error.name = name;
    return error;
  }
  return new Error(String(err));
}

// Requests that want JSON get JSON errors. Pages get the overlay over a blank page.
// Kiln's own endpoints and the data loader are JSON even when a browser opens them.
function wantsJson(req: IncomingMessage, pathname: string): boolean {
  if (pathname.startsWith("/api/") || pathname.startsWith("/__kiln/")) return true;
  const accept = req.headers.accept ?? "";
  return accept.includes("application/json") && !accept.includes("text/html");
}

// The page a failed request was for. Loader requests name it in ?path=.
function pageFor(pathname: string, url: string, origin: string): string {
  if (pathname !== "/__kiln/data") return pathname;
  const path = new URL(url, origin).searchParams.get("path") ?? "/";
  return new URL(path, origin).pathname;
}

function fixStack(vite: ViteDevServer, error: Error) {
  try {
    vite.ssrFixStacktrace(error);
  } catch {
    // Keep the original stack when Vite can't rewrite it.
  }
}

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

// ---- Dev server -----------------------------------------------------------------

export async function startDev(port: number) {
  assertAppFolder();
  await preflightImports();
  assertVersionsMatch();

  const startedAt = performance.now();
  (globalThis as { __KILN_DEV__?: boolean }).__KILN_DEV__ = true;
  loadEnvFiles("development");

  const entries = resolveEntries();
  const origin = `http://localhost:${port}`;
  const stats = new DevStats();
  let vite!: ViteDevServer;
  let lastRenderFailed = false;

  // The server handler is built once. It is rebuilt only after a file under
  // app/ or packages/ changes, not on every request.
  let handler: Handler | null = null;
  async function currentHandler(): Promise<Handler> {
    if (handler) return handler;
    const mod = await vite.ssrLoadModule(entries.server);
    const createHandler = getHandlerFactory(mod, entries.server);
    handler = createHandler({ head: "", entry: `/${entries.clientRel}` });
    return handler;
  }

  async function handleSsr(req: IncomingMessage, res: ServerResponse) {
    const url = req.url ?? "/";
    const pathname = new URL(url, origin).pathname;
    const method = req.method ?? "GET";
    const start = performance.now();

    if (pathname === "/__kiln" || pathname === "/__kiln/") {
      const fragment = new URL(url, origin).searchParams.has("fragment");
      res.statusCode = 200;
      res.setHeader("content-type", "text/html; charset=utf-8");
      res.end(renderDashboard(stats, buildCacheStats(), fragment));
      return;
    }

    try {
      const current = await currentHandler();
      const response = await current(await toWebRequest(req, origin));

      const isHtml = (response.headers.get("content-type") ?? "").includes("text/html");
      const body = isHtml
        ? injectOverlay(await vite.transformIndexHtml(url, await response.text()))
        : Buffer.from(await response.arrayBuffer());

      res.statusCode = response.status;
      response.headers.forEach((value, key) => {
        if (key !== "content-length" && key !== "set-cookie") res.setHeader(key, value);
      });
      const cookies = response.headers.getSetCookie();
      if (cookies.length) res.setHeader("set-cookie", cookies);
      res.end(body);

      lastRenderFailed = false;
      const ms = performance.now() - start;
      stats.recordRequest({ method, path: pathname, status: response.status, ms });
      log.request(method, pathname, response.status, formatDuration(ms));
    } catch (err) {
      const error = toError(err);
      fixStack(vite, error);
      lastRenderFailed = true;

      const ms = performance.now() - start;
      stats.recordRequest({ method, path: pathname, status: 500, ms });
      stats.recordError({ method, path: pathname, message: `${error.name}: ${error.message}` });
      log.error(`${method} ${pathname} 500 ${formatDuration(ms)}`);
      printError(error, `${method} ${pathname}`);

      const page = pageFor(pathname, url, origin);
      const payload = toOverlayError(error, { method, pathname: page, forPath: page });

      if (wantsJson(req, pathname)) {
        res.statusCode = 500;
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ error: error.message, overlay: payload }));
        return;
      }

      // The page never rendered, so the overlay opens over a blank document.
      const shell = blankPage(`${error.name}: ${error.message}`);
      const html = injectOverlay(await vite.transformIndexHtml(url, shell).catch(() => shell), payload);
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
    plugins: [
      ...kiln({
        root: paths.root,
        pagesDir: paths.pagesDir,
        apiDir: paths.apiDir,
        appDir: paths.appDir,
      }),
      overlayPlugin(),
    ],
    logLevel: "warn",
    // Kiln's overlay replaces Vite's, so a compile error shows in one place.
    server: { middlewareMode: true, hmr: { server, overlay: false } },
  });

  // Any change under app/ or packages/ makes the cached handler stale.
  vite.watcher.on("all", (_event, file) => {
    const f = file.replace(/\\/g, "/");
    if (f.includes("/app/") || f.includes("/packages/")) handler = null;
  });

  // Server-side changes don't trigger client HMR. Reload the error page
  // once the file that caused the failure changes.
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
        `${colors.sky(`${origin}/__kiln`)}  ${colors.gray("dashboard (dev only)")}`,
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
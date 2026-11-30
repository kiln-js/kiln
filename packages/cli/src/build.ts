import fs from "node:fs";
import path from "node:path";
import { build } from "vite";
import { kiln } from "@kiln-js/vite-plugin";
import { adaptVercel } from "@kiln-js/adapter-vercel";
import { adaptNode } from "@kiln-js/adapter-node";
import { adaptBun } from "@kiln-js/adapter-bun";
import { paths, defaultPort, configuredAdapter } from "./paths";
import { resolveEntries } from "./entries";
import { loadEnvFiles } from "./env";
import { log, box, colors, task, formatBytes, formatDuration } from "./log";
import { detectEngine } from "./engine";
import { attachStylesheetsToEntry } from "./assets";

const TARGETS = ["none", "vercel", "node", "bun"];

function dirSize(dir: string): number {
  if (!fs.existsSync(dir)) return 0;
  return fs.readdirSync(dir, { withFileTypes: true }).reduce((sum, entry) => {
    const full = path.join(dir, entry.name);
    return sum + (entry.isDirectory() ? dirSize(full) : fs.statSync(full).size);
  }, 0);
}

export async function runBuild(target = "none") {
  const selected = target === "none" ? configuredAdapter : target;
  if (!TARGETS.includes(selected)) {
    throw new Error(`Unknown target "${selected}". Use one of: ${TARGETS.join(", ")}`);
  }

  const total = performance.now();
  loadEnvFiles("production");
  const engine = detectEngine();
  const entries = resolveEntries();

  // One plugin instance per build, because the two builds run at the same time.
  const makePlugins = () =>
    kiln({
      root: paths.root,
      pagesDir: paths.pagesDir,
      apiDir: paths.apiDir,
      appDir: paths.appDir,
    });

  log.info(`Building for production ${colors.gray(`· target ${selected} · ${engine.label}`)}`);

  // The server bundle does not depend on the client output (it receives the asset
  // paths at runtime), so both builds run together. They share one task because the
  // spinner redraws a single line and two of them would overwrite each other.
  await task("client + server bundles", () =>
    Promise.all([
      build({
        root: paths.root,
        plugins: makePlugins(),
        logLevel: "warn",
        build: {
          outDir: paths.clientOut,
          emptyOutDir: true,
          manifest: true,
          // One stylesheet, linked in <head> on every page. Page CSS is no longer
          // fetched by JavaScript after the page has arrived.
          cssCodeSplit: false,
          // Skips gzipping every asset only to print its size.
          reportCompressedSize: false,
          rollupOptions: { input: entries.client },
        },
      }),
      build({
        root: paths.root,
        plugins: makePlugins(),
        logLevel: "warn",
        build: {
          ssr: entries.server,
          outDir: paths.serverOut,
          emptyOutDir: true,
          reportCompressedSize: false,
          rollupOptions: { output: { entryFileNames: "server.js" } },
        },
      }),
    ])
  );

  // Lists the single stylesheet under the entry, so `kiln start` and the adapters
  // (which read entry.css) still link it.
  attachStylesheetsToEntry(paths.clientOut, entries.clientRel);

  const adapterOptions = {
    root: paths.root,
    clientOut: paths.clientOut,
    serverOut: paths.serverOut,
    clientRel: entries.clientRel,
  };

  if (selected === "vercel") {
    await task(`vercel output (${engine.bundler})`, () => adaptVercel({ ...adapterOptions, bundler: engine.bundler }));
  }
  if (selected === "node") {
    await task("node server", () => adaptNode({ ...adapterOptions, port: defaultPort }));
  }
  if (selected === "bun") {
    await task("bun server", () => adaptBun({ ...adapterOptions, port: defaultPort }));
  }

  const lines = [
    `${colors.bold("Build complete")} ${colors.gray(formatDuration(performance.now() - total))}`,
    `${colors.sky("client")}  ${formatBytes(dirSize(paths.clientOut))}`,
    `${colors.violet("server")}  ${formatBytes(dirSize(paths.serverOut))}`,
    `${colors.gray("engine")}  ${engine.label}`,
  ];
  if (selected === "vercel") {
    lines.push(`${colors.fire("vercel")}  .vercel/output ${colors.dim("→ vercel deploy --prebuilt")}`);
  }
  if (selected === "node") lines.push(`${colors.fire("node")}  dist/node/server.mjs ${colors.dim("→ node dist/node/server.mjs")}`);
  if (selected === "bun") lines.push(`${colors.fire("bun")}  dist/bun/server.mjs ${colors.dim("→ bun dist/bun/server.mjs")}`);
  box(lines, colors.mint);
}

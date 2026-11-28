import fs from "node:fs";
import path from "node:path";
import { build } from "vite";
import { kiln } from "@kiln-js/vite-plugin";
import { adaptVercel } from "@kiln-js/adapter-vercel";
import { adaptNode } from "@kiln-js/adapter-node";
import { adaptBun } from "@kiln-js/adapter-bun";
import { paths, configuredAdapter, defaultPort } from "./paths";
import { resolveEntries } from "./entries";
import { loadEnvFiles } from "./env";
import { log, task, box, colors, formatBytes, formatDuration } from "./log";
import { detectEngine } from "./engine";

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
  const plugins = kiln({
    root: paths.root,
    pagesDir: paths.pagesDir,
    apiDir: paths.apiDir,
    appDir: paths.appDir,
  });

  log.info(`Building for production ${colors.gray(`· target ${selected} · ${engine.label}`)}`);

  await task("client bundle", () =>
    build({
      root: paths.root,
      plugins,
      logLevel: "warn",
      build: {
        outDir: paths.clientOut,
        emptyOutDir: true,
        manifest: true,
        rollupOptions: { input: entries.client },
      },
    })
  );

  await task("server bundle", () =>
    build({
      root: paths.root,
      plugins,
      logLevel: "warn",
      build: {
        ssr: entries.server,
        outDir: paths.serverOut,
        emptyOutDir: true,
        rollupOptions: { output: { entryFileNames: "server.js" } },
      },
    })
  );

  if (selected === "vercel") {
    await task(`vercel output (${engine.bundler})`, () =>
      adaptVercel({
        root: paths.root,
        clientOut: paths.clientOut,
        serverOut: paths.serverOut,
        clientRel: entries.clientRel,
        bundler: engine.bundler,
      })
    );
  }

  if (selected === "node") {
    await task("node server", () =>
      adaptNode({
        root: paths.root,
        clientOut: paths.clientOut,
        serverOut: paths.serverOut,
        clientRel: entries.clientRel,
        port: defaultPort,
      })
    );
  }

  if (selected === "bun") {
    await task("bun server", () =>
      adaptBun({
        root: paths.root,
        clientOut: paths.clientOut,
        serverOut: paths.serverOut,
        clientRel: entries.clientRel,
        port: defaultPort,
      })
    );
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
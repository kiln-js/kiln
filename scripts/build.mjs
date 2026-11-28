// scripts/build.mjs
// Builds every Kiln package with esbuild, emits declarations with tsc,
// then verifies that every @kiln-js import has a matching export.
//
// Usage:
//   node scripts/build.mjs            # all packages, in dependency order
//   node scripts/build.mjs cli md     # only the named packages

import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "package.json"));
const tscBin = require.resolve("typescript/bin/tsc");

// Dependency order: a package is built after the packages it imports.
const PACKAGES = [
    { dir: "core", entries: ["src/index.ts", "src/scan.ts"], platform: "node" },
    { dir: "cache", entries: ["src/index.ts"], platform: "node" },
    { dir: "server", entries: ["src/index.ts"], platform: "node" },
    { dir: "testing", entries: ["src/index.ts"], platform: "node" },
    { dir: "image", entries: ["src/index.ts"], platform: "node" },
    { dir: "db", entries: ["src/index.ts"], platform: "node" },
    { dir: "auth", entries: ["src/index.ts"], platform: "node" },
    { dir: "client", entries: ["src/index.ts"], platform: "browser" },
    { dir: "md", entries: ["src/index.ts", "src/runtime.ts"], platform: "node" },
    { dir: "vite-plugin", entries: ["src/index.ts"], platform: "node" },
    { dir: "adapter-vercel", entries: ["src/index.ts"], platform: "node" },
    { dir: "adapter-bun", entries: ["src/index.ts"], platform: "node" },
    { dir: "adapter-node", entries: ["src/index.ts"], platform: "node" },
    { dir: "cli", entries: ["src/index.ts"], platform: "node", banner: "#!/usr/bin/env node" },
];

// ---- Export verification ------------------------------------------------------

// Names a built file exports, including `export { a as b }` and `export function x`.
function namesExportedBy(text) {
    const names = new Set();
    for (const m of text.matchAll(/export\s*\{([^}]*)\}/g)) {
        for (const part of m[1].split(",")) {
            const name = part.trim().split(/\s+as\s+/).pop()?.trim();
            if (name) names.add(name);
        }
    }
    for (const m of text.matchAll(/export\s+(?:async\s+)?(?:function|const|let|class)\s+([A-Za-z_$][\w$]*)/g)) {
        names.add(m[1]);
    }
    return names;
}

// "@kiln-js/core/scan" -> packages/core/dist/scan.js
function distFileFor(spec) {
    const [, pkg, sub] = spec.match(/^@kiln-js\/([^/]+)(?:\/(.+))?$/);
    return path.join(root, "packages", pkg, "dist", `${sub ?? "index"}.js`);
}

function verifyExports() {
    const problems = [];
    const cache = new Map();
    // Matches a built file's import list. Type-only specifiers are removed by
    // esbuild, so they never appear in the output.
    const IMPORT = /import\s*\{([^}]*)\}\s*from\s*"(@kiln-js\/[^"]+)"/g;

    for (const pkg of PACKAGES) {
        const dist = path.join(root, "packages", pkg.dir, "dist");
        if (!fs.existsSync(dist)) continue;

        for (const file of fs.readdirSync(dist).filter((f) => f.endsWith(".js"))) {
            const text = fs.readFileSync(path.join(dist, file), "utf8");
            for (const m of text.matchAll(IMPORT)) {
                const spec = m[2];
                const target = distFileFor(spec);

                if (!fs.existsSync(target)) {
                    problems.push(`${pkg.dir}/${file} imports from ${spec}, but that package has no build output`);
                    continue;
                }
                if (!cache.has(target)) cache.set(target, namesExportedBy(fs.readFileSync(target, "utf8")));
                const exported = cache.get(target);

                for (const raw of m[1].split(",")) {
                    const part = raw.trim();
                    if (!part || part.startsWith("type ")) continue; // type-only: erased at build time
                    const name = part.split(/\s+as\s+/)[0]?.trim();
                    if (name && !exported.has(name)) {
                        problems.push(`${pkg.dir}/${file} imports "${name}" from ${spec}, but that build does not export it`);
                    }
                }
            }
        }
    }
    return problems;
}

// ---- Build --------------------------------------------------------------------

const only = process.argv.slice(2);
const selected = PACKAGES.filter((p) => only.length === 0 || only.includes(p.dir));
if (selected.length === 0) {
    console.error(`No package matches: ${only.join(", ")}`);
    process.exit(1);
}

for (const pkg of selected) {
    const dir = path.join(root, "packages", pkg.dir);
    const out = path.join(dir, "dist");
    fs.rmSync(out, { recursive: true, force: true });
    console.log(`→ @kiln-js/${pkg.dir}`);

    await build({
        entryPoints: pkg.entries.map((e) => path.join(dir, e)),
        outdir: out,
        bundle: true,
        format: "esm",
        platform: pkg.platform,
        target: "es2022",
        jsx: "automatic",
        // Dependencies stay external, so each package resolves them from node_modules.
        packages: "external",
        banner: pkg.banner ? { js: pkg.banner } : undefined,
        logLevel: "warning",
    });

    execFileSync(process.execPath, [tscBin, "-p", "tsconfig.json", "--emitDeclarationOnly"], {
        cwd: dir,
        stdio: "inherit",
    });
}

const problems = verifyExports();
if (problems.length > 0) {
    console.error("\nExport check failed. These imports would break at runtime:");
    for (const p of problems) console.error(`  ✖ ${p}`);
    console.error("\nFix the export in the package that owns the name, then rebuild everything.");
    process.exit(1);
}

console.log(`Built ${selected.length} package${selected.length === 1 ? "" : "s"}. Exports verified.`);
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { paths } from "./paths";

const ENTRY_PACKAGES = ["@kiln-js/core", "@kiln-js/server", "@kiln-js/client", "@kiln-js/md"];

interface Failure {
    name: string;
    file: string;
    message: string;
}

// Picks the runtime target from a package's `exports` entry, ignoring type-only
// conditions. Exports can be a string, an array of fallbacks, or a nested map.
function exportTarget(value: unknown): string | null {
    if (typeof value === "string") return value.startsWith("./") ? value : null;
    if (Array.isArray(value)) {
        for (const item of value) {
            const found = exportTarget(item);
            if (found) return found;
        }
        return null;
    }
    if (value && typeof value === "object") {
        const conditions = value as Record<string, unknown>;
        for (const key of ["import", "node", "default"]) {
            const found = exportTarget(conditions[key]);
            if (found) return found;
        }
    }
    return null;
}

// Finds a package the same way Node does: walking up from the app folder.
// Returns the file Node would load for `import "<name>"`.
function resolvePackage(name: string): { file: string } | null {
    let dir = paths.root;
    for (; ;) {
        const pkgDir = path.join(dir, "node_modules", ...name.split("/"));
        const pkgJson = path.join(pkgDir, "package.json");
        if (fs.existsSync(pkgJson)) {
            const json = JSON.parse(fs.readFileSync(pkgJson, "utf8"));
            const rel =
                exportTarget(json.exports?.["."]) ??
                (typeof json.module === "string" ? json.module : null) ??
                (typeof json.main === "string" ? json.main : null) ??
                "index.js";
            return { file: path.join(pkgDir, rel) };
        }
        const parent = path.dirname(dir);
        if (parent === dir) return null;
        dir = parent;
    }
}

// Imports each entry point. A missing named export is a SyntaxError at link time,
// so it shows up here, before any page renders.
export async function preflightImports(): Promise<void> {
    const failures: Failure[] = [];

    for (const name of ENTRY_PACKAGES) {
        const resolved = resolvePackage(name);
        if (!resolved) continue; // not installed. A page that imports it reports the error.

        try {
            await import(pathToFileURL(resolved.file).href);
        } catch (err) {
            failures.push({
                name,
                file: path.relative(paths.root, resolved.file).replace(/\\/g, "/"),
                message: err instanceof Error ? err.message : String(err),
            });
        }
    }

    if (failures.length === 0) return;

    const lines = failures.map((f) => `  ${f.name}  (${f.file})\n    ${f.message}`).join("\n");
    throw new Error(
        `Kiln cannot load its own packages in this folder:\n${lines}\n\n` +
        `The packages in use do not export what the app needs. This usually means an\n` +
        `old published copy is installed under this folder or a parent folder.\n\n` +
        `Fix:\n` +
        `  1. Run  Get-Command kiln -All  and remove any global install:\n` +
        `       npm uninstall -g @kiln-js/cli\n` +
        `       bun remove -g @kiln-js/cli\n` +
        `  2. Delete the stray folders reported above (node_modules and .kiln under examples\\).\n` +
        `  3. From the monorepo root, run  bun install  and  node scripts/build.mjs\n` +
        `  4. From the app folder, run  bun run dev`
    );
}
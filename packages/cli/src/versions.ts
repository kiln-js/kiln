import fs from "node:fs";
import path from "node:path";
import { paths } from "./paths";

// Every package the app can use. The CLI's own package is shown as "kiln".
export const KILN_PACKAGES = [
    "@kiln-js/core",
    "@kiln-js/server",
    "@kiln-js/client",
    "@kiln-js/vite-plugin",
    "@kiln-js/md",
    "@kiln-js/adapter-vercel",
    "@kiln-js/auth",
] as const;

export interface InstalledPackage {
    name: string;
    version: string | null;
    location: string | null;
    linked: boolean;
}

export function cliVersion(): string {
    const file = new URL("../package.json", import.meta.url);
    return JSON.parse(fs.readFileSync(file, "utf8")).version as string;
}

// Walks up from the app folder the way Node does, and returns the package folder.
function findPackageDir(name: string): string | null {
    let dir = paths.root;
    for (; ;) {
        const candidate = path.join(dir, "node_modules", ...name.split("/"));
        if (fs.existsSync(path.join(candidate, "package.json"))) return candidate;
        const parent = path.dirname(dir);
        if (parent === dir) return null;
        dir = parent;
    }
}

export function inspectPackages(): InstalledPackage[] {
    return KILN_PACKAGES.map((name) => {
        const dir = findPackageDir(name);
        if (!dir) return { name, version: null, location: null, linked: false };

        const real = fs.realpathSync(dir);
        const version = JSON.parse(fs.readFileSync(path.join(real, "package.json"), "utf8")).version as string;
        const location = path.relative(paths.root, real).replace(/\\/g, "/") || ".";
        return { name, version, location, linked: real.includes(`${path.sep}packages${path.sep}`) };
    });
}

// A prerelease/build suffix on the same release (e.g. 0.4.3-hotfix) still
// satisfies a stable CLI version, while a different release never does.
// function versionsMatch(installed: string, expected: string): boolean {
//     if (installed === expected) return true;
//     const base = (version: string) => version.split(/[-+]/, 1)[0];
//     return base(installed) === base(expected) && !/[-+]/.test(expected);
// }

// export function findVersionProblems(): InstalledPackage[] {
//     const expected = cliVersion();
//     return inspectPackages().filter(
//         (p) => p.version !== null && !versionsMatch(p.version, expected)
//     );
// }

// export function assertVersionsMatch(): void {
//     const problems = findVersionProblems();
//     if (problems.length === 0) return;

//     const expected = cliVersion();
//     const list = problems.map((p) => `  ${p.name} ${p.version} at ${p.location}`).join("\n");
//     throw new Error(
//         `The Kiln packages in this app do not match the CLI (${expected}):\n${list}\n\n` +
//         `Mixed versions cause "does not provide an export named" errors.\n` +
//         `Run  kiln doctor  for the full list.`
//     );
// }
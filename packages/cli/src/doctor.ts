import fs from "node:fs";
import path from "node:path";
import { scanRoutes } from "@kiln-js/core/scan";
import { paths } from "./paths";
import { log, colors } from "./log";
import { runtime, nodeVersion } from "./runtime";
import { cliVersion, inspectPackages } from "./versions";

type Status = "ok" | "warn" | "fail";

interface Check {
    name: string;
    status: Status;
    detail: string;
}

interface Section {
    title: string;
    checks: Check[];
}

const file = (rel: string) => path.join(paths.root, rel);
const exists = (rel: string) => fs.existsSync(file(rel));
const read = (rel: string) => (exists(rel) ? fs.readFileSync(file(rel), "utf8") : "");

function atLeast(version: string, min: string): boolean {
    const a = version.split(".").map(Number);
    const b = min.split(".").map(Number);
    for (let i = 0; i < b.length; i++) {
        if ((a[i] ?? 0) !== b[i]) return (a[i] ?? 0) > b[i];
    }
    return true;
}

// True when a source file under app/ contains the text.
function appSourceContains(needle: string): boolean {
    const walk = (dir: string): boolean => {
        if (!fs.existsSync(dir)) return false;
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            if (entry.name === "node_modules") continue;
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                if (walk(full)) return true;
            } else if (/\.(tsx?|jsx?|mdx?)$/.test(entry.name) && fs.readFileSync(full, "utf8").includes(needle)) {
                return true;
            }
        }
        return false;
    };
    return walk(file("app"));
}

function runtimeSection(): Section {
    const checks: Check[] = [];
    if (runtime === "bun") {
        const version = (globalThis as unknown as { Bun: { version: string } }).Bun.version;
        const ok = atLeast(version, "1.1.0");
        checks.push({ name: "Runtime", status: ok ? "ok" : "warn", detail: `Bun ${version}${ok ? "" : " (1.1 or later recommended)"}` });
    } else {
        const ok = Number(nodeVersion.split(".")[0]) >= 18;
        checks.push({ name: "Runtime", status: ok ? "ok" : "fail", detail: `Node ${nodeVersion}${ok ? "" : " (18 or later required)"}` });
    }
    checks.push({ name: "Kiln CLI", status: "ok", detail: `kiln ${cliVersion()}` });
    return { title: "Runtime", checks };
}

function projectSection(): Section {
    const checks: Check[] = [];
    checks.push({
        name: "package.json",
        status: exists("package.json") ? "ok" : "fail",
        detail: exists("package.json") ? "found" : "missing. Run kiln doctor inside an app folder.",
    });
    checks.push({
        name: "node_modules",
        status: exists("node_modules") ? "ok" : "fail",
        detail: exists("node_modules") ? "installed" : "missing. Run bun install.",
    });
    checks.push({
        name: "tsconfig.json",
        status: exists("tsconfig.json") ? "ok" : "warn",
        detail: exists("tsconfig.json") ? "found" : "missing. kiln typecheck needs it.",
    });
    try {
        const routes = scanRoutes(paths.pagesDir);
        checks.push({
            name: "Routes",
            status: routes.length > 0 ? "ok" : "fail",
            detail: routes.length > 0 ? `${routes.length} page routes, no conflicts` : "no pages in app/pages",
        });
    } catch (err) {
        checks.push({ name: "Routes", status: "fail", detail: err instanceof Error ? err.message : String(err) });
    }
    return { title: "Project", checks };
}

function packagesSection(): Section {
    const expected = cliVersion();
    const checks = inspectPackages().map((p): Check => {
        const used = appSourceContains(`"${p.name}"`);
        if (p.version === null) {
            return used
                ? { name: p.name, status: "fail", detail: "imported by the app but not installed. Run bun install." }
                : { name: p.name, status: "warn", detail: "not installed (optional)" };
        }
        if (p.version !== expected) {
            return { name: p.name, status: "fail", detail: `${p.version}, but the CLI is ${expected}. Run bun install at the monorepo root.` };
        }
        return {
            name: p.name,
            status: "ok",
            detail: `${p.version} · ${p.linked ? "linked to the monorepo" : "installed"} · ${p.location}`,
        };
    });
    return { title: "Packages", checks };
}

function configSection(): Section {
    const checks: Check[] = [];

    const usesDb = appSourceContains("DATABASE_URL");
    const envDefines = /^DATABASE_URL=/m.test(read(".env.local") + read(".env"));
    checks.push({
        name: "DATABASE_URL",
        status: !usesDb || envDefines ? "ok" : "warn",
        detail: !usesDb ? "not used" : envDefines ? "set in .env files" : "used in code but not in .env.local",
    });

    const usesMd = appSourceContains("@kiln-js/md");
    const configHasMd = /\bmd\s*\(/.test(read("vite.config.ts") + read("vite.config.js"));
    checks.push({
        name: "Markdown plugin",
        status: !usesMd || configHasMd ? "ok" : "warn",
        detail: !usesMd ? "not used" : configHasMd ? "registered in vite.config" : "imported but md() is not in vite.config",
    });

    const reactCopy = exists("node_modules/react-dom/node_modules/react");
    checks.push({
        name: "React copies",
        status: reactCopy ? "warn" : "ok",
        detail: reactCopy ? "two copies installed. Hooks can break. Pin one version." : "one copy",
    });

    return { title: "Configuration", checks };
}

const ICON: Record<Status, string> = {
    ok: colors.mint("✔"),
    warn: colors.yellow("!"),
    fail: colors.red("✖"),
};

export function runDoctor(): number {
    log.info("Checking this project");
    const sections = [runtimeSection(), projectSection(), packagesSection(), configSection()];
    const all = sections.flatMap((s) => s.checks);
    const width = Math.max(...all.map((c) => c.name.length)) + 2;

    for (const section of sections) {
        console.log(`\n  ${colors.bold(section.title)}`);
        for (const c of section.checks) {
            console.log(`    ${ICON[c.status]} ${c.name.padEnd(width)} ${colors.gray(c.detail)}`);
        }
    }

    const fails = all.filter((c) => c.status === "fail").length;
    const warns = all.filter((c) => c.status === "warn").length;
    console.log("");
    if (fails) log.error(`${fails} problem${fails === 1 ? "" : "s"} to fix${warns ? `, ${warns} warning${warns === 1 ? "" : "s"}` : ""}`);
    else if (warns) log.warn(`No blocking problems, ${warns} warning${warns === 1 ? "" : "s"}`);
    else log.success("Everything looks good");

    return fails ? 1 : 0;
}
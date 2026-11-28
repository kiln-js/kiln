import { createServer as createViteServer } from "vite";
import { kiln } from "@kiln-js/vite-plugin";
import { scanRoutes, type RouteRecord } from "@kiln-js/core/scan";
import { paths } from "./paths";
import { resolveEntries } from "./entries";
import { loadEnvFiles } from "./env";
import { log, colors, formatDuration } from "./log";
import { diagnose } from "./hints";
import { parseFrames } from "./errors";

interface Result {
    url: string;
    status: number | "error";
    ms: number;
    problems: string[];
    warnings: string[];
}

// /blog/:slug becomes /blog/example, and /docs/*path becomes /docs/a/b
export function samplePath(pattern: string): string {
    const parts = pattern
        .split("/")
        .filter(Boolean)
        .map((seg) => (seg.startsWith(":") ? "example" : seg.startsWith("*") ? "a/b" : seg));
    return "/" + parts.join("/");
}

export async function runTests(filters: string[]): Promise<number> {
    loadEnvFiles("development");
    const entries = resolveEntries();
    const origin = "http://localhost";

    const vite = await createViteServer({
        root: paths.root,
        appType: "custom",
        plugins: kiln({ pagesDir: paths.pagesDir, apiDir: paths.apiDir, appDir: "app" }),
        logLevel: "silent",
        server: { middlewareMode: true, hmr: false },
    });

    const results: Result[] = [];
    try {
        const mod = await vite.ssrLoadModule(entries.server);
        const handler = (mod.createHandler as (a: unknown) => (r: Request) => Promise<Response>)({
            head: "",
            entry: `/${entries.clientRel}`,
        });

        const routes: RouteRecord[] = scanRoutes(paths.pagesDir).filter((r) => r.mode !== "client");
        const selected = routes.filter((r) => {
            const url = samplePath(r.pattern);
            return filters.length === 0 || filters.some((f) => url.startsWith(f));
        });

        log.info(`Rendering ${selected.length} page${selected.length === 1 ? "" : "s"}`);

        for (const route of selected) {
            const url = samplePath(route.pattern);
            const started = performance.now();
            const ms = () => performance.now() - started;

            try {
                const res = await handler(new Request(origin + url));
                const body = await res.text();
                const problems: string[] = [];
                const warnings: string[] = [];

                if (res.status >= 500) problems.push(`HTTP ${res.status} from the server`);
                if (res.status === 404) warnings.push("404 for the sample URL. Add fixture data if this page needs it.");
                if (body.trim().length === 0) problems.push("empty response body");
                if (/<title>Kiln App<\/title>/.test(body)) warnings.push("no <kiln:title>, so the default title is used");
                if (body.includes("Internal Server Error")) problems.push("the error page was rendered");

                results.push({ url, status: res.status, ms: ms(), problems, warnings });
            } catch (err) {
                const error = err instanceof Error ? err : new Error(String(err));
                vite.ssrFixStacktrace(error);
                const hints = diagnose(error, parseFrames(error.stack ?? "")).map((h) => h.title);
                results.push({
                    url,
                    status: "error",
                    ms: ms(),
                    problems: [`${error.name}: ${error.message}`, ...hints.map((h) => `hint: ${h}`)],
                    warnings: [],
                });
            }
        }
    } finally {
        await vite.close();
    }

    printResults(results);
    const failed = results.filter((r) => r.problems.length > 0).length;
    return failed;
}

function printResults(results: Result[]) {
    for (const r of results) {
        const ok = r.problems.length === 0;
        const status = r.status === "error" ? colors.red("ERR") : r.status >= 500 ? colors.red(String(r.status)) : colors.mint(String(r.status));
        console.log(`  ${ok ? colors.mint("✔") : colors.red("✖")} ${r.url.padEnd(28)} ${status}  ${colors.gray(formatDuration(r.ms))}`);
        for (const p of r.problems) console.log(`      ${colors.red("✖")} ${p}`);
        for (const w of r.warnings) console.log(`      ${colors.yellow("!")} ${w}`);
    }

    const failed = results.filter((r) => r.problems.length > 0).length;
    console.log("");
    if (failed) log.error(`${failed} of ${results.length} page${results.length === 1 ? "" : "s"} failed`);
    else log.success(`All ${results.length} page${results.length === 1 ? "" : "s"} rendered`);
}
import fs from "node:fs";
import path from "node:path";
import { build as esbuild } from "esbuild";

export type Bundler = "bun" | "esbuild";

export interface VercelAdapterOptions {
    root: string;
    clientOut: string;
    serverOut: string;
    clientRel: string;
    // "bun" uses Bun.build when running under Bun. "esbuild" works everywhere.
    bundler?: Bundler;
}

interface ManifestEntry {
    file: string;
    css?: string[];
}

interface VercelJson {
    headers?: unknown[];
    redirects?: unknown[];
    rewrites?: { source: string; destination: string }[];
    cleanUrls?: boolean;
    trailingSlash?: boolean;
}

function readVercelJson(root: string): VercelJson {
    const file = path.join(root, "vercel.json");
    if (!fs.existsSync(file)) return {};
    return JSON.parse(fs.readFileSync(file, "utf8")) as VercelJson;
}

// Bundles the Edge entry into one file. Bun is used only when it is the running runtime.
async function bundleEdge(entry: string, bundler: Bundler): Promise<string> {
    const define = { "process.env.NODE_ENV": JSON.stringify("production") };

    if (bundler === "bun") {
        const Bun = (globalThis as unknown as {
            Bun?: {
                build(options: unknown): Promise<{
                    success: boolean;
                    logs: { message: string }[];
                    outputs: { text(): Promise<string> }[];
                }>;
            };
        }).Bun;

        if (Bun) {
            const result = await Bun.build({
                entrypoints: [entry],
                target: "browser",
                format: "esm",
                minify: true,
                define,
            });
            if (!result.success) {
                throw new Error(`Vercel bundle failed:\n${result.logs.map((l) => l.message).join("\n")}`);
            }
            return result.outputs[0].text();
        }
    }

    const result = await esbuild({
        entryPoints: [entry],
        bundle: true,
        write: false,
        platform: "browser",
        format: "esm",
        target: "es2022",
        jsx: "automatic",
        minify: true,
        define,
        logLevel: "silent",
    });
    return Buffer.from(result.outputFiles[0].contents).toString("utf8");
}

export async function adaptVercel(opts: VercelAdapterOptions): Promise<void> {
    const bundler = opts.bundler ?? "esbuild";
    const outRoot = path.join(opts.root, ".vercel", "output");
    const staticDir = path.join(outRoot, "static");
    const funcDir = path.join(outRoot, "functions", "index.func");

    fs.rmSync(outRoot, { recursive: true, force: true });
    fs.mkdirSync(funcDir, { recursive: true });

    // 1. Static files are served from Vercel's CDN.
    fs.cpSync(opts.clientOut, staticDir, { recursive: true });

    // 2. Resolve hashed asset names from the Vite manifest.
    const manifestPath = path.join(opts.clientOut, ".vite", "manifest.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as Record<string, ManifestEntry>;
    const entry = manifest[opts.clientRel];
    if (!entry) throw new Error(`No manifest entry for ${opts.clientRel}`);

    const assets = {
        head: (entry.css ?? []).map((href) => `<link rel="stylesheet" href="/${href}">`).join("\n"),
        entry: `/${entry.file}`,
    };

    // 3. A small edge entry that connects the SSR bundle to the asset map.
    const entryFile = path.join(opts.root, ".kiln", "vercel-entry.ts");
    fs.mkdirSync(path.dirname(entryFile), { recursive: true });
    fs.writeFileSync(
        entryFile,
        `import { createHandler } from ${JSON.stringify(path.join(opts.serverOut, "server.js"))};

const handler = createHandler(${JSON.stringify(assets)});

export default function edge(request: Request): Promise<Response> {
  return handler(request);
}
`
    );

    // 4. Bundle the handler and its dependencies into one Edge file.
    fs.writeFileSync(path.join(funcDir, "index.js"), await bundleEdge(entryFile, bundler));

    // 5. Runtime settings for the function.
    fs.writeFileSync(
        path.join(funcDir, ".vc-config.json"),
        JSON.stringify({ runtime: "edge", entrypoint: "index.js" }, null, 2)
    );

    // 6. Routing: vercel.json headers and redirects, then static files, then rewrites, then Kiln.
    const custom = readVercelJson(opts.root);
    const config: Record<string, unknown> = {
        version: 3,
        headers: custom.headers ?? [],
        redirects: custom.redirects ?? [],
        routes: [
            { handle: "filesystem" },
            ...(custom.rewrites ?? []).map((r) => ({ src: r.source, dest: r.destination })),
            { src: "/(.*)", dest: "/index" },
        ],
    };
    if (custom.cleanUrls !== undefined) config.cleanUrls = custom.cleanUrls;
    if (custom.trailingSlash !== undefined) config.trailingSlash = custom.trailingSlash;

    fs.writeFileSync(path.join(outRoot, "config.json"), JSON.stringify(config, null, 2));
}
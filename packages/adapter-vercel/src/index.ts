// packages/adapter-vercel/src/index.ts
import fs from "node:fs";
import path from "node:path";

export interface VercelAdapterOptions {
    root: string;
    clientOut: string;
    serverOut: string;
    clientRel: string;
}

interface ManifestEntry {
    file: string;
    css?: string[];
}

export async function adaptVercel(opts: VercelAdapterOptions): Promise<void> {
    const outRoot = path.join(opts.root, ".vercel", "output");
    const staticDir = path.join(outRoot, "static");
    const funcDir = path.join(outRoot, "functions", "index.func");

    fs.rmSync(outRoot, { recursive: true, force: true });
    fs.mkdirSync(funcDir, { recursive: true });

    // 1. Static files are served from Vercel's CDN.
    fs.cpSync(opts.clientOut, staticDir, { recursive: true });

    // 2. Resolve hashed asset names from the Vite manifest, as `kiln start` does.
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

    // 4. Bundle React, Kiln, and every page into one file the Edge runtime can load.
    const result = await Bun.build({
        entrypoints: [entryFile],
        target: "browser",
        format: "esm",
        minify: true,
        define: { "process.env.NODE_ENV": JSON.stringify("production") },
    });
    if (!result.success) {
        const msg = result.logs.map((l) => l.message).join("\n");
        throw new Error(`Vercel bundle failed:\n${msg}`);
    }
    fs.writeFileSync(path.join(funcDir, "index.js"), await result.outputs[0].text());

    // 5. Tell Vercel how to run the function and route requests.
    fs.writeFileSync(
        path.join(funcDir, ".vc-config.json"),
        JSON.stringify({ runtime: "edge", entrypoint: "index.js" }, null, 2)
    );
    fs.writeFileSync(
        path.join(outRoot, "config.json"),
        JSON.stringify(
            {
                version: 3,
                routes: [{ handle: "filesystem" }, { src: "/(.*)", dest: "/index" }],
            },
            null,
            2
        )
    );
}
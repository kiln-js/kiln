export interface Engine {
    runtime: "bun" | "node";
    version: string;
    bundler: "bun" | "esbuild";
    label: string;
}

// Bun runs the CLI when `bun run build` (or bunx) starts it. Node runs it otherwise.
export function detectEngine(): Engine {
    const bun = (globalThis as { Bun?: { version: string } }).Bun;
    if (bun) {
        return { runtime: "bun", version: bun.version, bundler: "bun", label: `bun ${bun.version} · Bun.build` };
    }
    return {
        runtime: "node",
        version: process.versions.node,
        bundler: "esbuild",
        label: `node ${process.versions.node} · esbuild`,
    };
}
import path from "node:path";
import { paths } from "./paths";

export interface Hint {
    title: string;
    steps: string[];
}

interface FrameLike {
    file: string;
}

const norm = (p: string) => p.replace(/\\/g, "/");
const rel = (file: string) => norm(path.relative(paths.root, file));

const BROWSER_GLOBAL =
    /^(window|document|localStorage|sessionStorage|navigator|matchMedia|IntersectionObserver|ResizeObserver|location|history)$/;

// Recognizes common Kiln mistakes and explains the fix.
export function diagnose(error: Error, frames: FrameLike[]): Hint[] {
    const hints: Hint[] = [];
    const msg = error.message;
    const layout = frames.find((f) => /_layout\.[jt]sx?$/.test(norm(f.file)));
    const browserName = msg.match(/^(\w+) is not defined/)?.[1];

    if (error.name === "ReferenceError" && browserName && BROWSER_GLOBAL.test(browserName)) {
        hints.push({
            title: `"${browserName}" is a browser API, but it ran while the server rendered the page`,
            steps: [
                layout
                    ? `The code is in a layout: ${rel(layout.file)}. Layouts render on the server for server and universal pages.`
                    : "The code runs during server rendering. Server and universal pages render on the server.",
                "Move the code into useEffect, which runs only in the browser.",
                "Or wrap the browser-only part in <ClientOnly fallback={...}> from @kiln-js/core.",
                "If the whole page needs the browser, use the .client suffix for that page.",
            ],
        });
    }

    if (/Cannot find module|Failed to resolve import|Could not resolve|Cannot find package/.test(msg)) {
        hints.push({
            title: "An import could not be resolved",
            steps: [
                "Check the path: relative paths start with ./ or ../, and file names are case-sensitive.",
                "For packages, run bun install in the project root.",
                "After adding a dependency, restart kiln dev.",
            ],
        });
    }

    if (/must export "createHandler/.test(msg)) {
        hints.push({
            title: "The server entry does not export createHandler",
            steps: [
                "app/server.ts must export: export function createHandler(assets) { ... }",
                "Use createAppHandler from @kiln-js/server inside it.",
            ],
        });
    }

    if (/server-only and cannot be imported/.test(msg)) {
        hints.push({
            title: "A .server module is imported by browser code",
            steps: [
                "Move the import into a loader or action, which the build removes from the browser bundle.",
                "Or move the helper that uses it into a .server module.",
            ],
        });
    }

    if (/DATABASE_URL is not set/.test(msg)) {
        hints.push({
            title: "A required environment variable is missing",
            steps: [
                "Add DATABASE_URL to .env.local for local development.",
                "On Vercel, add it under Settings → Environment Variables.",
            ],
        });
    }

    if (/Invalid environment/.test(msg)) {
        hints.push({
            title: "Environment validation failed",
            steps: ["Each line under the message names a variable. Add it to .env.local or fix its value."],
        });
    }

    if (error.name === "SyntaxError" && frames.some((f) => norm(f.file).endsWith(".md"))) {
        hints.push({
            title: "A Markdown file reached the JavaScript parser",
            steps: [
                "Add md() from @kiln-js/md to the plugins in vite.config.ts.",
                "Restart kiln dev after changing the config.",
            ],
        });
    }

    if (/Hydration failed|did not match|Text content does not match|#418|#423|#425/.test(msg)) {
        hints.push({
            title: "The server and the browser rendered different HTML",
            steps: [
                "Common causes: Date.now(), Math.random(), toLocaleString(), and window checks during render.",
                "Move those values into useEffect, or wrap them in <ClientOnly>.",
            ],
        });
    }

    if (/conflict: .* both map to/.test(msg)) {
        hints.push({
            title: "Two files map to the same URL",
            steps: [
                "Rename one of the files, or move it into a (group) folder if it should share a layout without changing the URL.",
            ],
        });
    }

    return hints;
}
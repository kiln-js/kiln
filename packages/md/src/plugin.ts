// packages/md/src/plugin.ts
import fs from "node:fs";
import path from "node:path";
import type { Plugin, ResolvedConfig } from "vite";
import { parseMarkdown } from "./parse";

export interface MdOptions {
    /** Folder whose .md files become pages. Default: app/pages */
    dir?: string;
    /** Module whose default export maps tag names to components. */
    components?: string;
    /** Allow raw HTML inside Markdown. Default: false */
    html?: boolean;
}

// Vite runs JSX and import analysis only on .tsx/.jsx-style IDs,
// so generated pages carry this suffix.
const SUFFIX = ".kiln-md.tsx";
const norm = (p: string) => p.replace(/\\/g, "/");

export function generateModule(src: string, opts: { components?: string; html: boolean }): string {
    const { frontmatter, tokens, headings } = parseMarkdown(src);

    return [
        `import { createElement as h, Fragment } from "react";`,
        `import { Title } from "@kiln-js/core";`,
        `import { Markdown } from "@kiln-js/md/runtime";`,
        opts.components
            ? `import __mdComponents from ${JSON.stringify(opts.components)};`
            : `const __mdComponents = undefined;`,
        `export const frontmatter = ${JSON.stringify(frontmatter)};`,
        `export const headings = ${JSON.stringify(headings)};`,
        `const tokens = ${JSON.stringify(tokens)};`,
        `export default function MarkdownPage() {`,
        `  return h(Fragment, null,`,
        `    frontmatter.title ? h(Title, null, frontmatter.title) : null,`,
        `    h(Markdown, { tokens, components: __mdComponents, allowHtml: ${opts.html} }));`,
        `}`,
    ].join("\n");
}

export function mdPlugin(opts: MdOptions = {}): Plugin {
    const html = opts.html ?? false;
    let root = process.cwd();
    let pagesRoot = "";
    let components = "";

    const isPage = (file: string) => norm(file).endsWith(".md") && norm(file).startsWith(pagesRoot);

    return {
        name: "kiln:md",

        configResolved(config: ResolvedConfig) {
            root = config.root;
            pagesRoot = norm(path.resolve(root, opts.dir ?? "app/pages")) + "/";
            components = opts.components ? norm(path.resolve(root, opts.components)) : "";
        },

        resolveId(source, importer) {
            if (!source.endsWith(".md")) return;
            const abs = path.isAbsolute(source)
                ? source
                : path.resolve(importer ? path.dirname(importer.split("?")[0]) : root, source);
            if (isPage(abs)) return norm(abs) + SUFFIX;
        },

        load(id) {
            if (!id.endsWith(SUFFIX)) return;
            const mdPath = id.slice(0, -SUFFIX.length);
            this.addWatchFile(mdPath);
            const src = fs.readFileSync(mdPath, "utf8");
            return { code: generateModule(src, { components, html }), map: null };
        },

        // Fallback: if the raw .md still reaches the transform stage, render it anyway.
        transform(code, id) {
            const file = id.split("?")[0];
            if (!isPage(file)) return;
            return { code: generateModule(code, { components, html }), map: null };
        },
    };
}
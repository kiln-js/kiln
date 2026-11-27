// packages/md/src/parse.ts
import { marked } from "marked";

export type Frontmatter = Record<string, string>;
export interface Heading { depth: number; text: string; id: string }
export interface ParsedMarkdown { frontmatter: Frontmatter; tokens: Tok[]; headings: Heading[] }

type Tok = Record<string, any>;

// Reads a leading block of flat "key: value" lines between --- markers.
export function splitFrontmatter(src: string): { data: Frontmatter; body: string } {
    const m = src.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
    if (!m) return { data: {}, body: src };

    const data: Frontmatter = {};
    for (const line of m[1].split(/\r?\n/)) {
        const kv = line.match(/^([\w-]+):\s*(.*)$/);
        if (kv) data[kv[1]] = kv[2].replace(/^(["'])(.*)\1$/, "$2");
    }
    return { data, body: src.slice(m[0].length) };
}

export function slugify(text: string): string {
    return text
        .toLowerCase()
        .trim()
        .replace(/[^\p{L}\p{N}\s-]/gu, "")
        .replace(/\s+/g, "-");
}

const plain = (s: string) => s.replace(/[*_`~[\]]/g, "");

// Drops the raw source text, which the renderer never uses, to keep the module small.
function strip(t: Tok): Tok {
    const { raw: _raw, ...rest } = t;
    for (const key of ["tokens", "items"]) {
        if (Array.isArray(rest[key])) rest[key] = rest[key].map(strip);
    }
    if (Array.isArray(rest.header)) rest.header = rest.header.map(strip);
    if (Array.isArray(rest.rows)) rest.rows = rest.rows.map((row: Tok[]) => row.map(strip));
    return rest;
}

export function parseMarkdown(src: string): ParsedMarkdown {
    const { data, body } = splitFrontmatter(src);
    const lexed = marked.lexer(body) as unknown as Tok[];

    const seen = new Map<string, number>();
    const headings: Heading[] = [];

    for (const t of lexed) {
        if (t.type !== "heading") continue;
        const text = plain(t.text);
        const base = slugify(text) || "section";
        const n = seen.get(base) ?? 0;
        seen.set(base, n + 1);
        t.id = n ? `${base}-${n}` : base;
        headings.push({ depth: t.depth, text, id: t.id });
    }

    return { frontmatter: data, tokens: lexed.map(strip), headings };
}
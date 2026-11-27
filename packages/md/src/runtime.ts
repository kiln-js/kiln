// packages/md/src/runtime.ts
import { createElement as h, Fragment, type ComponentType, type ReactNode } from "react";

export type Token = Record<string, any>;

export interface MdCodeProps {
  lang?: string;
  code: string;
}

export type MdTag =
  | "h1" | "h2" | "h3" | "h4" | "h5" | "h6"
  | "p" | "a" | "img" | "pre" | "code" | "strong" | "em" | "del" | "br"
  | "ul" | "ol" | "li" | "input" | "blockquote" | "hr"
  | "table" | "thead" | "tbody" | "tr" | "th" | "td";

export type MdComponents = Partial<Record<MdTag, ComponentType<any> | string>>;

export interface MarkdownProps {
  tokens: Token[];
  components?: MdComponents;
  allowHtml?: boolean;
}

const TAGS: MdTag[] = [
  "h1", "h2", "h3", "h4", "h5", "h6", "p", "a", "img", "pre", "code", "strong", "em", "del", "br",
  "ul", "ol", "li", "input", "blockquote", "hr", "table", "thead", "tbody", "tr", "th", "td",
];

function CodeBlock({ lang, code }: MdCodeProps) {
  return h("pre", { "data-lang": lang || undefined }, h("code", null, code));
}

// Each default is the plain HTML tag name, except code blocks, which need a wrapper.
const defaults: Record<string, unknown> = Object.fromEntries(TAGS.map((t) => [t, t]));
defaults.pre = CodeBlock;

const ENTITIES: Record<string, string> = {
  "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'",
};
const decode = (s: string) => s.replace(/&(?:amp|lt|gt|quot|#39);/g, (m) => ENTITIES[m]);

function createRenderer(C: Record<string, any>, allowHtml: boolean) {
  const tag = (name: string) => C[name] ?? name;

  const inline = (tokens: Token[] = []): ReactNode[] =>
    tokens.map((t, i) => inlineNode(t, i));

  function inlineNode(t: Token, key: number): ReactNode {
    switch (t.type) {
      case "strong":
        return h(tag("strong"), { key }, ...inline(t.tokens));
      case "em":
        return h(tag("em"), { key }, ...inline(t.tokens));
      case "del":
        return h(tag("del"), { key }, ...inline(t.tokens));
      case "codespan":
        return h(tag("code"), { key }, decode(t.text));
      case "br":
        return h(tag("br"), { key });
      case "link":
        return h(tag("a"), { key, href: t.href, title: t.title || undefined }, ...inline(t.tokens));
      case "image":
        return h(tag("img"), { key, src: t.href, alt: t.text, title: t.title || undefined });
      case "html":
        return allowHtml
          ? h("span", { key, dangerouslySetInnerHTML: { __html: t.text } })
          : h(Fragment, { key }, t.text);
      default:
        return t.tokens
          ? h(Fragment, { key }, ...inline(t.tokens))
          : h(Fragment, { key }, decode(t.text ?? ""));
    }
  }

  const blocks = (tokens: Token[] = []): ReactNode[] =>
    tokens.map((t, i) => blockNode(t, i));

  function blockNode(t: Token, key: number): ReactNode {
    switch (t.type) {
      case "space":
        return null;
      case "heading":
        return h(tag(`h${t.depth}`), { key, id: t.id }, ...inline(t.tokens));
      case "paragraph":
        return h(tag("p"), { key }, ...inline(t.tokens));
      case "code":
        return h(tag("pre"), { key, lang: t.lang || undefined, code: t.text });
      case "blockquote":
        return h(tag("blockquote"), { key }, ...blocks(t.tokens));
      case "hr":
        return h(tag("hr"), { key });
      case "list":
        return list(t, key);
      case "table":
        return table(t, key);
      case "html":
        return allowHtml
          ? h("div", { key, dangerouslySetInnerHTML: { __html: t.text } })
          : h(tag("p"), { key }, t.text);
      case "text":
        return h(Fragment, { key }, ...(t.tokens ? inline(t.tokens) : [decode(t.text)]));
      default:
        return null;
    }
  }

  function list(t: Token, key: number): ReactNode {
    const ordered = !!t.ordered;
    const items = (t.items as Token[]).map((item, i) =>
      h(tag("li"), { key: i }, ...listItem(item))
    );
    return h(
      tag(ordered ? "ol" : "ul"),
      { key, start: ordered && t.start !== 1 ? t.start : undefined },
      ...items
    );
  }

  function listItem(item: Token): ReactNode[] {
    const out: ReactNode[] = [];
    if (item.task) {
      out.push(
        h(tag("input"), { key: "task", type: "checkbox", checked: !!item.checked, disabled: true, readOnly: true })
      );
    }
    (item.tokens as Token[]).forEach((t, i) => out.push(blockNode(t, i)));
    return out;
  }

  function table(t: Token, key: number): ReactNode {
    const cell = (c: Token, i: number, name: "th" | "td") =>
      h(
        tag(name),
        { key: i, style: c.align ? { textAlign: c.align } : undefined },
        ...inline(c.tokens)
      );

    return h(
      tag("table"),
      { key },
      h(
        tag("thead"),
        { key: "head" },
        h(tag("tr"), { key: "row" }, ...(t.header as Token[]).map((c, i) => cell(c, i, "th")))
      ),
      h(
        tag("tbody"),
        { key: "body" },
        ...(t.rows as Token[][]).map((row, r) =>
          h(tag("tr"), { key: r }, ...row.map((c, i) => cell(c, i, "td")))
        )
      )
    );
  }

  return { blocks };
}

// Renders a token tree produced at build time. Tags are looked up in `components`,
// so any Markdown element can be restyled without touching the content.
export function Markdown({ tokens, components, allowHtml = false }: MarkdownProps) {
  const renderer = createRenderer({ ...defaults, ...components }, allowHtml);
  return h(Fragment, null, ...renderer.blocks(tokens));
}
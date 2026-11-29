// packages/core/src/head.tsx
import { createContext, useContext, useEffect, useLayoutEffect, isValidElement, type ReactNode } from "react";

export interface HeadSink {
  title?: string;
  // Head tag HTML strings, produced by <Meta> and <Head> during server render.
  tags?: string[];
}

export const HeadContext = createContext<HeadSink | null>(null);

export function HeadProvider({ value, children }: { value: HeadSink; children: ReactNode }) {
  return <HeadContext.Provider value={value}>{children}</HeadContext.Provider>;
}

function textOf(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  return "";
}

const escapeAttr = (v: string) =>
  v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

const VOID_TAGS = new Set(["link", "meta", "img", "br", "hr", "input", "source", "base", "col"]);

// Serializes one host element (link, meta, style, ...) to an HTML string.
// Anything else — components, fragments with non-element children — is skipped.
function elementToHtml(el: ReactNode): string | null {
  if (!isValidElement(el) || typeof el.type !== "string") return null;
  const props = el.props as Record<string, unknown>;
  let out = `<${el.type}`;
  for (const [key, value] of Object.entries(props)) {
    if (key === "children" || value == null || typeof value === "function" || typeof value === "object") continue;
    if (value === false) continue;
    out += value === true ? ` ${key}` : ` ${key}="${escapeAttr(String(value))}"`;
  }
  if (VOID_TAGS.has(el.type)) return out + ">";
  const inner = textOf(props.children as ReactNode);
  return `${out}>${inner}</${el.type}>`;
}

// useLayoutEffect warns during server rendering, so fall back to useEffect there.
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function Title({ children }: { children?: ReactNode }) {
  const sink = useContext(HeadContext);
  const title = textOf(children);

  // Server render: record the title so the handler can place it in <head>.
  if (sink) sink.title = title;

  // Browser: keep document.title in sync as pages change.
  useIsoLayoutEffect(() => {
    document.title = title;
  }, [title]);

  return null;
}

// <Meta name="description" content="..." /> — server render records the tag
// for <head>; the browser keeps document.title's neighbors alone and the
// component renders nothing in the body.
export function Meta(props: Record<string, unknown> & { children?: never }): null {
  const sink = useContext(HeadContext);
  if (sink) {
    const attrs: string[] = [];
    for (const [key, value] of Object.entries(props)) {
      if (key === "children" || value == null || typeof value === "object") continue;
      attrs.push(value === true ? key : `${key}="${escapeAttr(String(value))}"`);
    }
    const identity =
      props.name != null
        ? `meta:name=${String(props.name)}`
        : props.property != null
          ? `meta:property=${String(props.property)}`
          : "";
    (sink.tags ??= []).push(`<meta ${attrs.join(" ")} data-kiln-key="${escapeAttr(identity)}">`);
  }
  return null;
}

// <Head><link ... /></Head> — arbitrary elements destined for <head>. Children
// keep a data-kiln-key they already carry; the rest get "head:<position>" so
// hydration can match them.
export function Head({ children }: { children?: ReactNode }): null {
  const sink = useContext(HeadContext);
  if (sink) {
    const list = Array.isArray(children) ? children : [children];
    let position = 0;
    for (const child of list) {
      if (!isValidElement(child) || typeof child.type !== "string") continue;
      const props = child.props as Record<string, unknown>;
      const existing = typeof props["data-kiln-key"] === "string" ? props["data-kiln-key"] : `head:${position}`;
      const html = elementToHtml(child);
      if (html == null) continue;
      // The key rides on the element already; otherwise it is added to the
      // opening tag, before any children.
      if (typeof props["data-kiln-key"] === "string") {
        (sink.tags ??= []).push(html);
      } else {
        const openEnd = html.indexOf(">");
        if (openEnd === -1) {
          (sink.tags ??= []).push(html);
        } else {
          const selfClosing = openEnd === html.length - 2 && html.endsWith("/>");
          const before = selfClosing ? html.slice(0, openEnd - 1) : html.slice(0, openEnd);
          const after = html.slice(openEnd);
          (sink.tags ??= []).push(`${before} data-kiln-key="${escapeAttr(existing)}"${after}`);
        }
      }
      position++;
    }
  }
  return null;
}

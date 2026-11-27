// packages/core/src/head.tsx
import { createContext, useContext, useEffect, useLayoutEffect, type ReactNode } from "react";

export interface HeadSink {
  title?: string;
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
// packages/core/src/match.tsx
import type { ComponentType, ReactElement } from "react";

export function matchRoute<R extends { pattern: string }>(routes: R[], pathname: string) {
  const parts = pathname.split("/").filter(Boolean);
  for (const route of routes) {
    const segs = route.pattern.split("/").filter(Boolean);
    const params: Record<string, string> = {};
    let ok = true;
    let i = 0;
    for (const seg of segs) {
      if (seg.startsWith("*")) {
        params[seg.slice(1)] = parts.slice(i).map(decodeURIComponent).join("/");
        i = parts.length;
        break;
      }
      if (i >= parts.length) { ok = false; break; }
      if (seg.startsWith(":")) params[seg.slice(1)] = decodeURIComponent(parts[i]);
      else if (seg !== parts[i]) { ok = false; break; }
      i++;
    }
    if (ok && i === parts.length) return { route, params };
  }
  return null;
}

export function compose(page: ReactElement, layouts: ComponentType<any>[]) {
  let tree = page;
  for (const Layout of [...layouts].reverse()) tree = <Layout>{tree}</Layout>;
  return tree;
}
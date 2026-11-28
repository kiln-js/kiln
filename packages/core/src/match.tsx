// packages/core/src/match.tsx
import type { ComponentType, ReactElement } from "react";

// Patterns are split once per route object. Re-splitting on every request
// showed up under load as extra allocations on the match hot path.
const segmentCache = new WeakMap<object, string[]>();

function segments(route: object, pattern: string): string[] {
  let cached = segmentCache.get(route);
  if (!cached) {
    cached = pattern.split("/").filter(Boolean);
    segmentCache.set(route, cached);
  }
  return cached;
}

export function matchRoute<R extends { pattern: string }>(routes: R[], pathname: string) {
  const parts = pathname.split("/").filter(Boolean);
  for (const route of routes) {
    const segs = segments(route, route.pattern);
    const params: Record<string, string> = {};
    let ok = true;
    let i = 0;
    for (const seg of segs) {
      if (seg.charCodeAt(0) === 42 /* * */) {
        params[seg.slice(1)] = parts.slice(i).map(decodeURIComponent).join("/");
        i = parts.length;
        break;
      }
      if (i >= parts.length) {
        ok = false;
        break;
      }
      if (seg.charCodeAt(0) === 58 /* : */) params[seg.slice(1)] = decodeURIComponent(parts[i]);
      else if (seg !== parts[i]) {
        ok = false;
        break;
      }
      i++;
    }
    if (ok && i === parts.length) return { route, params };
  }
  return null;
}

export function compose(page: ReactElement, layouts: ComponentType<any>[]) {
  let tree = page;
  for (let i = layouts.length - 1; i >= 0; i--) {
    const Layout = layouts[i];
    tree = <Layout>{tree}</Layout>;
  }
  return tree;
}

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

// Matches routes against a pathname. The pathname is split once per call and
// empty segments (leading/trailing/duplicate slashes) are skipped while
// walking, instead of allocating a second filtered array on every request.
export function matchRoute<R extends { pattern: string }>(routes: R[], pathname: string) {
  const raw = pathname.split("/");
  const total = raw.length;
  for (const route of routes) {
    const segs = segments(route, route.pattern);
    const params: Record<string, string> = {};
    let ok = true;
    let i = 0;
    for (const seg of segs) {
      // Skip empty segments produced by leading, trailing, or duplicate slashes.
      while (i < total && raw[i] === "") i++;
      if (seg.charCodeAt(0) === 42 /* * */) {
        // Splat: every remaining non-empty segment, decoded, joined by "/".
        let out = "";
        let joiner = "";
        for (let j = i; j < total; j++) {
          const part = raw[j];
          if (part === "") continue;
          out += joiner + decodeURIComponent(part);
          joiner = "/";
        }
        params[seg.slice(1)] = out;
        i = total;
        break;
      }
      if (i >= total) {
        ok = false;
        break;
      }
      if (seg.charCodeAt(0) === 58 /* : */) params[seg.slice(1)] = decodeURIComponent(raw[i]);
      else if (seg !== raw[i]) {
        ok = false;
        break;
      }
      i++;
    }
    if (!ok) continue;
    // Only trailing empty segments may remain.
    while (i < total && raw[i] === "") i++;
    if (i === total) return { route, params };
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

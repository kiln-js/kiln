// Builds a URL from a route pattern: href("/blog/:slug", { slug: "hello world" }) -> "/blog/hello%20world".
// Splat params keep their slashes: href("/docs/*path", { path: "a/b" }) -> "/docs/a/b".

export function href(pattern: string, params: Record<string, string> = {}): string {
  const parts = pattern.split("/").filter(Boolean).map((segment) => {
    if (segment.startsWith(":")) {
      const value = params[segment.slice(1)];
      if (value === undefined) throw new Error(`href: missing param "${segment.slice(1)}" for ${pattern}`);
      return encodeURIComponent(value);
    }
    if (segment.startsWith("*")) {
      const value = params[segment.slice(1)];
      if (value === undefined) throw new Error(`href: missing param "${segment.slice(1)}" for ${pattern}`);
      return value.split("/").map(encodeURIComponent).join("/");
    }
    return segment;
  });
  return "/" + parts.join("/");
}

// Builds a URL from a route pattern: href("/blog/:slug", { slug: "hi" }) -> "/blog/hi"
export function href(
  pattern: string,
  params: Record<string, string | number> = {},
  query?: Record<string, string | number | boolean | undefined>,
): string {
  const path = pattern
    .split("/")
    .filter(Boolean)
    .map((seg) => {
      if (seg.startsWith(":") || seg.startsWith("*")) {
        const name = seg.slice(1);
        const value = params[name];
        if (value === undefined) throw new Error(`href: missing param "${name}" for ${pattern}`);
        const text = String(value);
        return seg.startsWith("*")
          ? text.split("/").map(encodeURIComponent).join("/")
          : encodeURIComponent(text);
      }
      return seg;
    })
    .join("/");

  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined) search.set(key, String(value));
  }
  const qs = search.toString();
  return `/${path}${qs ? `?${qs}` : ""}`;
}
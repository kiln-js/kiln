import { describe, expect, test } from "bun:test";
import { defineConfig, href } from "../src/index";

describe("href", () => {
  test("fills named params and encodes them", () => {
    expect(href("/blog/:slug", { slug: "hello world" })).toBe("/blog/hello%20world");
  });

  test("keeps the slashes in a splat param", () => {
    expect(href("/docs/*path", { path: "guide/install" })).toBe("/docs/guide/install");
  });

  test("returns the root and static pages unchanged", () => {
    expect(href("/")).toBe("/");
    expect(href("/about")).toBe("/about");
  });

  test("throws when a param is missing", () => {
    expect(() => href("/blog/:slug", {})).toThrow('missing param "slug"');
  });
});

describe("defineConfig", () => {
  test("returns the config it is given, typed", () => {
    const config = defineConfig({ pagesDir: "app/pages", types: { output: ".kiln/routes.ts" } });
    expect(config.pagesDir).toBe("app/pages");
    expect(config.types).toEqual({ output: ".kiln/routes.ts" });
  });
});

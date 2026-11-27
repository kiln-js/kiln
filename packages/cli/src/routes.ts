// packages/cli/src/routes.ts
import fs from "node:fs";
import path from "node:path";
import { scanRoutes, scanApi, type RouteRecord, type ApiRouteRecord } from "@kiln-js/core/scan";
import { paths } from "./paths";
import { colors, log, methodColor, table } from "./log";

const METHOD_RE =
  /export\s+(?:async\s+)?(?:function|const)\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g;

const MODE_COLORS = {
  universal: colors.mint,
  server: colors.sky,
  client: colors.violet,
} as const;

const rel = (file: string) => path.relative(paths.root, file).split(path.sep).join("/");

function methodsOf(file: string): string[] {
  const src = fs.readFileSync(file, "utf8");
  return [...src.matchAll(METHOD_RE)].map((m) => m[1]);
}

export function printRoutes() {
  const pages = scanRoutes(paths.pagesDir);
  const apis = scanApi(paths.apiDir);

  const rows = [
    ...pages.map((r: RouteRecord) => [
      colors.bold(r.pattern),
      colors.gray("page"),
      MODE_COLORS[r.mode](r.mode),
      colors.dim(rel(r.file)),
    ]),
    ...apis.map((r: ApiRouteRecord) => {
      const methods = methodsOf(r.file);
      return [
        colors.bold(r.pattern),
        colors.fire("api"),
        methods.map((m) => methodColor(m)(m)).join(" ") || colors.gray("none"),
        colors.dim(rel(r.file)),
      ];
    }),
  ];

  log.info(`${colors.bold(String(pages.length))} pages, ${colors.bold(String(apis.length))} api routes`);
  table(rows, ["PATTERN", "KIND", "MODE / METHODS", "FILE"]);
}
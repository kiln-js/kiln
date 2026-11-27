// packages/cli/src/generate.ts
import fs from "node:fs";
import path from "node:path";
import inquirer from "inquirer";
import { paths } from "./paths";
import { resolveEntries } from "./entries";
import { log } from "./log";

type Kind = "page" | "api" | "layout";
type RenderMode = "universal" | "server" | "client";

export interface GenerateOptions {
  mode?: string;
  loader?: boolean;
  methods?: string;
}

const SUFFIX: Record<RenderMode, string> = { universal: "", server: ".server", client: ".client" };
const ALL_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];

const toComponent = (name: string) => {
  const last = name.split("/").filter(Boolean).pop() ?? "Page";
  const cleaned = last.replace(/[^a-zA-Z0-9]+(.)?/g, (_, c: string | undefined) => (c ? c.toUpperCase() : ""));
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1) || "Page";
};

const normalizeName = (raw: string) => raw.trim().replace(/^\/+|\/+$/g, "").replace(/\.(tsx|ts)$/, "");

function pageTemplate(name: string, loader: boolean): string {
  const comp = toComponent(name);
  const loaderBlock = loader
    ? `export async function loader({ params }: { params: Record<string, string> }) {
  return { title: "${comp}", slug: params };
}

`
    : "";
  const dataProp = loader ? "data" : "";
  const props = loader ? "{ data, params }" : "{ params }";
  const propType = loader
    ? "{ data: { title: string; slug: Record<string, string> }; params: Record<string, string> }"
    : "{ params: Record<string, string> }";
  void dataProp;

  return `${loaderBlock}export default function ${comp}(${props}: ${propType}) {
  return (
    <section>
      <kiln:title>${comp}</kiln:title>
      <h1>${comp}</h1>
    </section>
  );
}
`;
}

function apiTemplate(methods: string[]): string {
  const handlers = methods.map((m) => {
    if (m === "GET" || m === "DELETE") {
      return `export async function ${m}({ params }: ApiContext) {
  return Response.json({ method: "${m}", params });
}
`;
    }
    return `export async function ${m}({ params, request }: ApiContext) {
  const body = await request.json();
  return Response.json({ method: "${m}", params, body });
}
`;
  });
  return `import type { ApiContext } from "@kiln-js/server";\n\n${handlers.join("\n")}`;
}

const LAYOUT_TEMPLATE = `import type { ReactNode } from "react";

export default function Layout({ children }: { children: ReactNode }) {
  return <section>{children}</section>;
}
`;

function targetFor(kind: Kind, name: string, mode: RenderMode): string {
  if (kind === "page") return path.join(paths.pagesDir, `${name}${SUFFIX[mode]}.tsx`);
  if (kind === "api") return path.join(paths.apiDir, `${name}.ts`);
  return path.join(paths.pagesDir, name, "_layout.tsx");
}

export async function runGenerate(kindArg?: string, nameArg?: string, opts: GenerateOptions = {}) {
  resolveEntries(); // keeps .kiln/env.d.ts (kiln:title types) fresh

  const { kind } = await inquirer.prompt<{ kind: Kind }>([
    {
      type: "list",
      name: "kind",
      message: "What do you want to generate?",
      choices: [
        { name: "Page", value: "page" },
        { name: "API route", value: "api" },
        { name: "Layout", value: "layout" },
      ],
      default: kindArg,
      when: () => !["page", "api", "layout"].includes(kindArg ?? ""),
    },
  ]).then((a) => ({ kind: (kindArg as Kind) ?? a.kind }));

  const { name: rawName } = await inquirer.prompt<{ name: string }>([
    {
      type: "input",
      name: "name",
      message: "Route path (e.g. blog/[slug], (marketing)/pricing):",
      default: nameArg,
      when: () => !nameArg,
      validate: (v: string) => /^[\w\-\[\]().\/]+$/.test(normalizeName(v)) || "Use letters, -, _, [], (), or /",
    },
  ]).then((a) => ({ name: nameArg ?? a.name }));

  const name = normalizeName(rawName);

  let mode = (opts.mode ?? "universal") as RenderMode;
  if (kind === "page" && !opts.mode) {
    mode = (
      await inquirer.prompt<{ mode: RenderMode }>([
        {
          type: "list",
          name: "mode",
          message: "Rendering mode:",
          choices: ["universal", "server", "client"],
          default: "universal",
        },
      ])
    ).mode;
  }

  let loader = !!opts.loader;
  if (kind === "page" && opts.loader === undefined && mode !== "client") {
    loader = (
      await inquirer.prompt<{ loader: boolean }>([
        { type: "confirm", name: "loader", message: "Add a loader?", default: false },
      ])
    ).loader;
  }

  let methods: string[] = [];
  if (kind === "api") {
    if (opts.methods) {
      methods = opts.methods.split(",").map((m) => m.trim().toUpperCase());
    } else {
      methods = (
        await inquirer.prompt<{ methods: string[] }>([
          {
            type: "checkbox",
            name: "methods",
            message: "HTTP methods:",
            choices: ALL_METHODS.map((m) => ({ name: m, value: m, checked: m === "GET" })),
          },
        ])
      ).methods;
    }
    const invalid = methods.filter((m) => !ALL_METHODS.includes(m));
    if (invalid.length) throw new Error(`Unsupported method(s): ${invalid.join(", ")}`);
    if (methods.length === 0) throw new Error("Pick at least one HTTP method");
  }

  const file = targetFor(kind, name, mode);
  if (fs.existsSync(file)) {
    throw new Error(`${path.relative(paths.root, file)} already exists`);
  }

  const content =
    kind === "page" ? pageTemplate(name, loader) : kind === "api" ? apiTemplate(methods) : LAYOUT_TEMPLATE;

  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);

  log.success(`Created ${path.relative(paths.root, file).replace(/\\/g, "/")}`);
  log.info("Run `kiln routes` to see the new route.");
}
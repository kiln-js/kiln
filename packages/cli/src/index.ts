#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { cac } from "cac";
import { banner, colors } from "./log";
import { VERSION } from "./version";

// Every command is imported on demand. Running `kiln`, `kiln --help` or
// `kiln --version` therefore never loads Vite, the Kiln config or any command code.

type Options = Record<string, unknown>;

interface CommandSpec {
  name: string;
  group: "Develop" | "Create" | "Inspect";
  description: string;
  alias?: string;
  options?: [flag: string, description: string][];
  run: (args: unknown[], options: Options) => unknown;
}

async function portFrom(value: unknown): Promise<number> {
  if (value === undefined) return (await import("./paths")).defaultPort;
  const port = Number(value);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error(`Invalid port "${String(value)}".`);
  return port;
}

const commands: CommandSpec[] = [
  {
    name: "dev",
    group: "Develop",
    description: "Start the dev server with SSR and HMR",
    options: [["--port <port>", "Port to listen on"]],
    run: async (_a, o) => (await import("./dev")).startDev(await portFrom(o.port)),
  },
  {
    name: "build",
    group: "Develop",
    description: "Build client and server bundles",
    options: [["--target <target>", "Deploy target: none | node | bun | vercel"]],
    run: async (_a, o) => (await import("./build")).runBuild((o.target as string | undefined) ?? "none"),
  },
  {
    name: "start",
    group: "Develop",
    description: "Serve the production build",
    options: [
      ["--port <port>", "Port to listen on"],
      ["--access-log", "Log every request (default: on at a terminal, off when piped)"],
      ["--no-access-log", "Disable per-request logging"],
    ],
    run: async (_a, o) => (await import("./start")).runStart(await portFrom(o.port), o.accessLog as boolean | undefined),
  },
  {
    name: "create [name]",
    group: "Create",
    description: "Scaffold a new Kiln app",
    run: async (a) => (await import("./create")).runCreate(a[0] as string | undefined),
  },
  {
    name: "generate [kind] [name]",
    group: "Create",
    description: "Generate a page, API route, or layout",
    alias: "g",
    options: [
      ["--mode <mode>", "Page mode: universal | server | client"],
      ["--loader", "Add a loader to a page"],
      ["--methods <methods>", "API methods, comma-separated (GET,POST)"],
    ],
    run: async (a, o) => (await import("./generate")).runGenerate(a[0] as string | undefined, a[1] as string | undefined, o),
  },
  {
    name: "routes",
    group: "Inspect",
    description: "Print the route table",
    run: async () => (await import("./routes")).printRoutes(),
  },
  {
    name: "doctor",
    group: "Inspect",
    description: "Check the project and its environment",
    run: async () => (await import("./doctor")).runDoctor(),
  },
  {
    name: "typecheck",
    group: "Inspect",
    description: "Run TypeScript over the project",
    run: async () => (await import("./typecheck")).runTypecheck(),
  },
  {
    name: "test [...paths]",
    group: "Inspect",
    description: "Render every page and report errors",
    run: async (a) => (await import("./test")).runTests((a[0] as string[] | undefined) ?? []),
  },
];

// ---- Home screen --------------------------------------------------------------

// Looks only at the current folder, so it costs nothing and never loads the config.
function nextSteps(cwd = process.cwd()): string[] {
  const has = (...parts: string[]) => fs.existsSync(path.join(cwd, ...parts));
  const step = (cmd: string, why: string) => `  ${colors.sky(cmd.padEnd(22))}${colors.gray(why)}`;

  if (has("app", "pages")) {
    return [
      step("kiln dev", "start developing"),
      has("dist", "client", ".vite", "manifest.json")
        ? step("kiln start", "serve the last build")
        : step("kiln build", "make a production build"),
      step("kiln doctor", "if something looks wrong"),
    ];
  }
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(cwd, "package.json"), "utf8")) as { workspaces?: unknown };
    if (pkg.workspaces) {
      return [`  ${colors.yellow("This is a monorepo root.")} ${colors.gray("cd into an app folder, then run kiln dev")}`];
    }
  } catch {
    // No package.json here.
  }
  return [step("kiln create my-app", "start a new app"), step("kiln --help", "show this screen")];
}

function printHome(): void {
  banner(VERSION);
  console.log(`  ${colors.bold("Usage")}  kiln ${colors.gray("<command> [options]")}\n`);

  const width = Math.max(...commands.map((c) => (c.alias ? `${c.name}, ${c.alias}` : c.name).length)) + 3;
  for (const group of ["Develop", "Create", "Inspect"] as const) {
    console.log(`  ${colors.fire(colors.bold(group))}`);
    for (const c of commands.filter((x) => x.group === group)) {
      const label = c.alias ? `${c.name}, ${c.alias}` : c.name;
      console.log(`    ${colors.sky(label.padEnd(width))}${c.description}`);
    }
    console.log("");
  }

  console.log(`  ${colors.fire(colors.bold("Next"))}`);
  for (const line of nextSteps()) console.log(line);
  console.log(`\n  ${colors.gray("kiln <command> --help for a command's options")}\n`);
}

// ---- Unknown commands -----------------------------------------------------------

function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length];
}

function suggest(given: string): string | undefined {
  // Full command names only: a one-letter alias would match almost any typo.
  const names = commands.map((c) => c.name.split(" ")[0]);
  const limit = given.length <= 3 ? 1 : 2;
  return names
    .map((n) => ({ n, d: n.startsWith(given) ? 0 : distance(given, n) }))
    .filter((x) => x.d <= limit)
    .sort((a, b) => a.d - b.d)[0]?.n;
}

// ---- Wiring ---------------------------------------------------------------------

const run = (fn: (...args: unknown[]) => unknown) => async (...args: unknown[]) => {
  try {
    const result = await fn(...args);
    if (typeof result === "number" && result !== 0) process.exitCode = result;
  } catch (err) {
    const { printError } = await import("./errors");
    printError(err, "while running kiln");
    process.exitCode = 1;
  }
};

const argv = process.argv.slice(2);
const known = new Set(commands.flatMap((c) => [c.name.split(" ")[0], ...(c.alias ? [c.alias] : [])]));

// Checked here instead of through cac's events, whose API differs between cac 6 and 7.
function unknownCommand(given: string): void {
  banner(VERSION);
  console.error(`  ${colors.red("Unknown command")} ${colors.bold(given)}`);
  const near = suggest(given);
  if (near) console.error(`  Did you mean ${colors.sky(`kiln ${near}`)}?`);
  console.error(`\n  ${colors.gray("Run kiln to see every command.")}\n`);
  process.exitCode = 1;
}

if (argv.length === 0 || (argv.length === 1 && (argv[0] === "-h" || argv[0] === "--help"))) {
  printHome();
} else if (!argv[0].startsWith("-") && !known.has(argv[0])) {
  unknownCommand(argv[0]);
} else {
  const cli = cac("kiln");

  for (const spec of commands) {
    const command = cli.command(spec.name, spec.description);
    if (spec.alias) command.alias(spec.alias);
    for (const [flag, description] of spec.options ?? []) command.option(flag, description);
    command.action(run((...a) => spec.run(a.slice(0, -1), a[a.length - 1] as Options)));
  }

  if (!argv[0].startsWith("-")) banner(VERSION);
  cli.help();
  cli.version(VERSION);
  cli.parse();
}

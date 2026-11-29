import { cac } from "cac";
import { startDev } from "./dev";
import { runBuild } from "./build";
import { runStart } from "./start";
import { printRoutes } from "./routes";
import { runCreate } from "./create";
import { runGenerate, type GenerateOptions } from "./generate";
import { runTypecheck } from "./typecheck";
import { runDoctor } from "./doctor";
import { runTests } from "./test";
import { banner } from "./log";
import { defaultPort } from "./paths";
import { printError } from "./errors";

const VERSION = "0.4.3";

const run =
  <A extends unknown[]>(fn: (...args: A) => unknown) =>
    async (...args: A) => {
      try {
        const result = await fn(...args);
        if (typeof result === "number" && result !== 0) process.exitCode = result;
      } catch (err) {
        printError(err, "while running kiln");
        process.exitCode = 1;
      }
    };

const cli = cac("kiln");

cli.command("create [name]", "Scaffold a new Kiln app").action(run((name?: string) => runCreate(name)));

cli
  .command("dev", "Start the dev server with SSR and HMR")
  .option("--port <port>", "Port to listen on")
  .action(run((o: { port?: number }) => startDev(Number(o.port ?? defaultPort))));

cli
  .command("build", "Build client and server bundles")
  .option("--target <target>", "Deploy target: none | node | bun | vercel")
  .action(run((o: { target?: string }) => runBuild(o.target ?? "none")));

cli
  .command("start", "Serve the production build")
  .option("--port <port>", "Port to listen on")
  .option("--access-log", "Log every request (default: on at a terminal, off when piped)")
  .option("--no-access-log", "Disable per-request logging")
  .action(run((o: { port?: number; accessLog?: boolean }) => runStart(Number(o.port ?? defaultPort), o.accessLog)));

cli.command("routes", "Print the route table").action(run(() => printRoutes()));

cli
  .command("generate [kind] [name]", "Generate a page, API route, or layout")
  .alias("g")
  .option("--mode <mode>", "Page mode: universal | server | client")
  .option("--loader", "Add a loader to a page")
  .option("--methods <methods>", "API methods, comma-separated (GET,POST)")
  .action(run((kind: string | undefined, name: string | undefined, options: GenerateOptions) =>
    runGenerate(kind, name, options)
  ));

cli.command("typecheck", "Run TypeScript over the project").action(run(() => runTypecheck()));

cli.command("doctor", "Check the project and its environment").action(run(() => runDoctor()));

cli
  .command("test [...paths]", "Render every page and report errors")
  .action(run((paths: string[]) => runTests(paths ?? [])));

const first = process.argv[2];
if (first && !first.startsWith("-")) banner(VERSION);

cli.help();
cli.version(VERSION);
cli.parse();
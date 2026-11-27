import { cac } from "cac";
import { startDev } from "./dev";
import { runBuild } from "./build";
import { runStart } from "./start";
import { printRoutes } from "./routes";
import { runCreate } from "./create";
import { runGenerate, type GenerateOptions } from "./generate";
import { banner } from "./log";
import { printError } from "./errors";

const VERSION = "0.1.0";

// Wraps each command so failures print a styled error instead of a stack dump.
const run =
  <A extends unknown[]>(fn: (...args: A) => unknown) =>
  async (...args: A) => {
    try {
      await fn(...args);
    } catch (err) {
      printError(err, "while running kiln");
      process.exitCode = 1;
    }
  };

const cli = cac("kiln");

cli
  .command("create [name]", "Scaffold a new Kiln app")
  .action(run((name?: string) => runCreate(name)));

cli
  .command("dev", "Start the dev server with SSR and HMR")
  .option("--port <port>", "Port to listen on", { default: 3000 })
  .action(run((o: { port: number }) => startDev(Number(o.port))));

cli
  .command("build", "Build client and server bundles")
  .option("--target <target>", "Deploy target: none | vercel", { default: "none" })
  .action(run((o: { target: string }) => runBuild(o.target)));

cli
  .command("start", "Serve the production build")
  .option("--port <port>", "Port to listen on", { default: 3000 })
  .action(run((o: { port: number }) => runStart(Number(o.port))));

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

const first = process.argv[2];
if (first && !first.startsWith("-")) banner(VERSION);

cli.help();
cli.version(VERSION);
cli.parse();
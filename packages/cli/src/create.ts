// packages/cli/src/create.ts
import fs from "node:fs";
import path from "node:path";
import inquirer from "inquirer";
import { log } from "./log";
import { projectFiles, type ProjectOptions } from "./templates";
import { spawn } from "node:child_process";

export async function runCreate(nameArg?: string) {
  const answers = await inquirer.prompt<ProjectOptions & { install: boolean }>([
    {
      type: "input",
      name: "name",
      message: "Project name:",
      default: nameArg ?? "my-kiln-app",
      validate: (v: string) => /^[a-z0-9][a-z0-9-_]*$/i.test(v) || "Use letters, numbers, - or _",
    },
    {
      type: "list",
      name: "template",
      message: "Template:",
      choices: [
        { name: "Minimal (one page)", value: "minimal" },
        { name: "Starter (about page, layout)", value: "starter" },
        { name: "Blog (groups, loader, pricing)", value: "blog" },
      ],
      default: "starter",
    },
    {
      type: "list",
      name: "defaultMode",
      message: "Rendering mode for the home page:",
      choices: ["universal", "server", "client"],
      default: "universal",
    },
    {
      type: "confirm",
      name: "api",
      message: "Include an example API route (app/api/health.ts)?",
      default: true,
    },
    {
      type: "checkbox",
      name: "extras",
      message: "Extras:",
      choices: [
        { name: "Environment file (.env)", value: "env", checked: true },
        { name: "Custom client and server entries", value: "entries" },
      ],
    },
    {
      type: "confirm",
      name: "linked",
      message: "Inside the Kiln monorepo (examples/)? Links workspace packages instead of npm.",
      default: true,
    },
    {
      type: "confirm",
      name: "install",
      message: "Install dependencies now?",
      default: true,
    },
  ]);

  const extras = (answers as unknown as { extras: string[] }).extras ?? [];
  const options: ProjectOptions = {
    name: answers.name,
    template: answers.template,
    defaultMode: answers.defaultMode,
    api: answers.api,
    env: extras.includes("env"),
    customEntries: extras.includes("entries"),
    linked: answers.linked,
  };

  const dir = path.resolve(process.cwd(), options.name);

  if (fs.existsSync(dir) && fs.readdirSync(dir).length > 0) {
    const { overwrite } = await inquirer.prompt<{ overwrite: boolean }>([
      {
        type: "confirm",
        name: "overwrite",
        message: `${dir} is not empty. Write files anyway?`,
        default: false,
      },
    ]);
    if (!overwrite) {
      log.info("Cancelled");
      return;
    }
  }

  log.step(`Writing project to ${dir}`);
  for (const [rel, content] of Object.entries(projectFiles(options))) {
    const target = path.join(dir, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }
  log.success(`Created ${options.name}`);

  if (answers.install) {
    log.step("Installing dependencies");
    await new Promise<void>(async (resolve, reject) => {
      const proc = spawn("bun", ["install"], { cwd: dir, stdio: "inherit", shell: true });
      proc.on("exit", (code) => (code === 0 ? resolve() : reject(new Error("bun install failed"))));
    });
  }

  log.info(`Next: cd ${options.name} && bun run dev`);
}
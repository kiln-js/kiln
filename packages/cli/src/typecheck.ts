import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { paths } from "./paths";
import { resolveEntries } from "./entries";
import { log, colors, formatDuration } from "./log";

const LINE = /^(.+?)\((\d+),(\d+)\): error (TS\d+): (.*)$/;

// Uses the project's own TypeScript, so the version matches the code.
function tscPath(): string {
    const req = createRequire(path.join(paths.root, "package.json"));
    return path.join(path.dirname(req.resolve("typescript/package.json")), "bin", "tsc");
}

function runTsc(): Promise<string> {
    return new Promise((resolve) => {
        const proc = spawn(process.execPath, [tscPath(), "--noEmit", "-p", "tsconfig.json", "--pretty", "false"], {
            cwd: paths.root,
        });
        let output = "";
        proc.stdout.on("data", (d) => (output += d));
        proc.stderr.on("data", (d) => (output += d));
        proc.on("close", () => resolve(output));
    });
}

export async function runTypecheck(): Promise<number> {
    resolveEntries(); // keeps .kiln/env.d.ts (the kiln:title types) current
    log.info("Typechecking");
    const started = performance.now();

    const output = await runTsc();
    const errors = output
        .split(/\r?\n/)
        .map((line) => line.match(LINE))
        .filter((m): m is RegExpMatchArray => m !== null);

    for (const [, file, line, col, code, message] of errors) {
        const shown = path.relative(paths.root, path.resolve(paths.root, file)).replace(/\\/g, "/");
        console.log(`  ${colors.red("✖")} ${colors.cyan(`${shown}:${line}:${col}`)} ${colors.gray(code)}`);
        console.log(`      ${message}`);
    }

    const time = formatDuration(performance.now() - started);
    if (errors.length === 0 && /error/i.test(output) === false) {
        log.success(`No type errors ${colors.gray(`(${time})`)}`);
        return 0;
    }
    if (errors.length === 0) {
        // tsc failed for a reason other than type errors, such as a missing tsconfig.
        console.log(output.trim());
        return 1;
    }
    log.error(`${errors.length} type error${errors.length === 1 ? "" : "s"} ${colors.gray(`(${time})`)}`);
    return errors.length;
}
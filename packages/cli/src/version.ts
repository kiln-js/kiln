import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// The CLI's own version, read from its package.json when the process starts.
// Nothing is baked into the bundle, so bumping package.json needs no rebuild.
// The search walks up from this file, so it works from src/ and from dist/.
function readVersion(): string {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 4; i++) {
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8")) as { version?: string };
      if (pkg.version) return pkg.version;
    } catch {
      // No package.json in this folder, keep walking up.
    }
    dir = path.dirname(dir);
  }
  return "unknown";
}

export const VERSION = readVersion();

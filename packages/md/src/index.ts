// packages/md/src/index.ts
import type { Plugin } from "vite";
import { mdPlugin, type MdOptions } from "./plugin";

export type { MdOptions } from "./plugin";

// Returns one Vite plugin, so it can go directly into the plugins array.
export function md(options: MdOptions = {}): Plugin {
    return mdPlugin(options);
}

export default md;
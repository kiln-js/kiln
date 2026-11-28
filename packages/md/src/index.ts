// packages/md/src/index.ts
import type { Plugin } from "vite";
import { mdPlugin, type MdOptions } from "./plugin";

export type { MdOptions } from "./plugin";

export interface MdAddon {
  name: string;
  enabled?: boolean;
  vite: () => Plugin[];
}

// Register in kiln.config.ts:  addons: [md()]
// The server and the Vite app both read that file. Do not also add md() to vite.config.
export function md(options: MdOptions = {}): MdAddon {
  return {
    name: "@kiln-js/md",
    vite: () => [mdPlugin(options)],
  };
}

export default md;

// kiln.config.ts: Kiln's settings for the project. The CLI, the Vite plugin, and the
// production server all read this file.
//
//   import { defineConfig } from "@kiln-js/core";
//   import { md } from "@kiln-js/md";
//   export default defineConfig({
//     server: { port: 3000 },
//     adapter: "node",
//     addons: [md()],
//   });

export type KilnAdapterName = "none" | "node" | "bun" | "vercel";

export interface KilnServerConfig {
  /** Default port for `kiln dev` and `kiln start` when --port is omitted. */
  port?: number;
  host?: string;
}

/**
 * An addon registered in kiln.config.ts. `vite()` returns Vite plugins.
 * Markdown, auth, and other packages export one of these — they are not
 * added by hand to vite.config.ts.
 */
export interface KilnAddon {
  name: string;
  enabled?: boolean;
  vite?: () => unknown[];
}

export interface KilnConfig {
  // Folders relative to the project root. Defaults: app/pages, app/api, app.
  pagesDir?: string;
  apiDir?: string;
  appDir?: string;
  // Generated route types. Set false to turn generation off.
  types?: false | { output?: string };
  server?: KilnServerConfig;
  /** Build/runtime adapter. Overridden by `kiln build --target`. */
  adapter?: KilnAdapterName;
  /** Addons such as md(). The app and the server read this list. */
  addons?: KilnAddon[];
  /** Alias of addons. */
  plugins?: KilnAddon[];
}

export function defineConfig<T extends KilnConfig>(config: T): T {
  return config;
}

export function enabledAddons(config: KilnConfig | null | undefined): KilnAddon[] {
  const list = [...(config?.addons ?? []), ...(config?.plugins ?? [])];
  return list.filter((addon) => addon && addon.enabled !== false);
}

// kiln.config.ts: Kiln's settings for the project. The CLI and the Vite plugin both read this file.
//
//   import { defineConfig } from "@kiln-js/core";
//   export default defineConfig({ pagesDir: "app/pages", types: { output: ".kiln/routes.d.ts" } });

export interface KilnConfig {
  // Folders relative to the project root. Defaults: app/pages, app/api, app.
  pagesDir?: string;
  apiDir?: string;
  appDir?: string;
  // Generated route types. Set false to turn generation off.
  types?: false | { output?: string };
}

export function defineConfig<T extends KilnConfig>(config: T): T {
  return config;
}

// packages/cli/src/paths.ts
import path from "node:path";
import { loadKilnConfig } from "@kiln-js/vite-plugin";

const root = process.cwd();
export const kilnConfig = loadKilnConfig(root);

export const paths = {
  root,
  pagesDir: path.resolve(root, kilnConfig.pagesDir ?? "app/pages"),
  apiDir: path.resolve(root, kilnConfig.apiDir ?? "app/api"),
  appDir: path.resolve(root, kilnConfig.appDir ?? "app"),
  kilnDir: path.resolve(root, ".kiln"),
  clientOut: path.resolve(root, "dist/client"),
  serverOut: path.resolve(root, "dist/server"),
};

export const defaultPort = kilnConfig.server?.port ?? 3000;
export const configuredAdapter = kilnConfig.adapter ?? "none";

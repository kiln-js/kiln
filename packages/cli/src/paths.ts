// packages/cli/src/paths.ts
import path from "node:path";

const root = process.cwd();

export const paths = {
  root,
  pagesDir: path.resolve(root, "app/pages"),
  apiDir: path.resolve(root, "app/api"),
  kilnDir: path.resolve(root, ".kiln"),
  clientOut: path.resolve(root, "dist/client"),
  serverOut: path.resolve(root, "dist/server"),
};
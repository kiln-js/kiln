// packages/cli/src/env.ts
import { loadEnv } from "vite";
import { paths } from "./paths";

// Loads .env, .env.local, .env.<mode>, and .env.<mode>.local into process.env.
// Real environment variables always win over file values.
export function loadEnvFiles(mode: "development" | "production") {
  const env = loadEnv(mode, paths.root, "");
  for (const [key, value] of Object.entries(env)) {
    if (process.env[key] === undefined) process.env[key] = value;
  }
  return env;
}
// packages/client/src/routes.ts
import type { ClientRoute } from "./types";

export function getInjectedRoutes(): ClientRoute[] {
  const routes = (globalThis as { __KILN_ROUTES__?: ClientRoute[] }).__KILN_ROUTES__;
  if (!routes) {
    throw new Error(
      "No routes found. Pass createClient({ routes }) or run through the Kiln plugin."
    );
  }
  return routes;
}
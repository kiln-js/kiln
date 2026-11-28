// Test helpers for Kiln apps. They build the same handler the server runs, without
// starting a server or the Vite plugin, so routes, API routes, actions and
// middleware can be tested directly.
//
//   const app = testApp({ routes: [page("/", home)], middleware: [...] });
//   const res = await app.get("/");
//   expect(res.status).toBe(200);

import {
  createAppHandler,
  type ActionModuleRoute,
  type ApiModule,
  type ApiRoute,
  type MiddlewareInput,
  type PageModule,
  type RenderMode,
  type RouteEntry,
  type SecurityOptions,
  type Specials,
} from "@kiln-js/server";

export interface TestAppOptions {
  routes?: RouteEntry[];
  api?: ApiRoute[];
  actions?: ActionModuleRoute[];
  middleware?: MiddlewareInput[];
  specials?: Specials;
  security?: SecurityOptions;
}

export interface TestApp {
  // The fetch handler itself, for requests built by hand.
  handler: (request: Request) => Promise<Response>;
  request(path: string, init?: RequestInit): Promise<Response>;
  get(path: string, init?: RequestInit): Promise<Response>;
  // Sends JSON for plain objects, and passes FormData or URLSearchParams through as a form.
  post(path: string, body?: unknown, init?: RequestInit): Promise<Response>;
  // Calls a server action the way the browser does: POST to /__kiln/action/<file#name>.
  action(file: string, name: string, input?: unknown, init?: RequestInit): Promise<Response>;
}

const ORIGIN = "http://localhost";

function withContentType(headers: HeadersInit | undefined, type: string): Headers {
  const out = new Headers(headers);
  if (!out.has("content-type")) out.set("content-type", type);
  return out;
}

export function testApp(options: TestAppOptions = {}): TestApp {
  const handler = createAppHandler({
    routes: options.routes ?? [],
    api: options.api ?? [],
    actions: options.actions ?? [],
    middleware: options.middleware ?? [],
    specials: options.specials ?? { errors: [], notFounds: [] },
    security: options.security,
    assets: { head: "", entry: "" },
  });

  const request = (path: string, init?: RequestInit) => handler(new Request(new URL(path, ORIGIN), init));

  const post = (path: string, body?: unknown, init: RequestInit = {}) => {
    if (body === undefined) return request(path, { ...init, method: "POST" });
    if (body instanceof FormData || body instanceof URLSearchParams) {
      return request(path, { ...init, method: "POST", body });
    }
    return request(path, {
      ...init,
      method: "POST",
      headers: withContentType(init.headers, "application/json"),
      body: JSON.stringify(body),
    });
  };

  return {
    handler,
    request,
    get: (path, init) => request(path, { ...init, method: "GET" }),
    post,
    action: (file, name, input, init) => post(`/__kiln/action/${encodeURIComponent(`${file}#${name}`)}`, input ?? null, init),
  };
}

// A page route for testApp. `mode` defaults to universal, like a file without a suffix.
export function page(pattern: string, module: PageModule, mode: RenderMode = "universal"): RouteEntry {
  return { pattern, mode, load: async () => module, layouts: [] };
}

export function apiRoute(pattern: string, module: ApiModule): ApiRoute {
  return { pattern, load: async () => module };
}

// A "use server" module. `file` is its path relative to app/, such as "actions/todos.ts".
export function actionModule(file: string, module: Record<string, unknown>): ActionModuleRoute {
  return { file, load: async () => module };
}

// Form values for post(), with the same encoding a browser uses for an HTML form.
export function formBody(values: Record<string, string>): URLSearchParams {
  return new URLSearchParams(values);
}

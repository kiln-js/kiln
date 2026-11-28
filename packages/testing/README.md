# @kiln-js/testing

Part of the Kiln framework.

Part of [Kiln](https://github.com/kiln-js/kiln), a file-based server-side rendering framework for React and Vite.

## Install

```bash
bun add -d @kiln-js/testing
```

## Usage

`testApp` builds the same handler the server runs, without starting a server or Vite. Routes, API routes, actions and middleware are passed in directly.

```ts
import { expect, test } from "bun:test";
import { actionModule, apiRoute, page, testApp } from "@kiln-js/testing";
import * as todos from "../app/actions/todos";
import * as home from "../app/pages/index";

const app = testApp({
  routes: [page("/", home)],
  api: [apiRoute("/api/health", { GET: () => Response.json({ ok: true }) })],
  actions: [actionModule("actions/todos.ts", todos)],
});

test("the home page renders", async () => {
  const res = await app.get("/");
  expect(res.status).toBe(200);
});

test("addTodo rejects a short title", async () => {
  const res = await app.action("actions/todos.ts", "addTodo", { title: "x" });
  expect(res.status).toBe(422);
});
```

## API

| Helper | Purpose |
|---|---|
| `testApp({ routes, api, actions, middleware, specials, security })` | Builds the app. Returns `get`, `post`, `request`, `action`, and the raw `handler`. |
| `page(pattern, module, mode?)` | A page route. `mode` defaults to `"universal"`. |
| `apiRoute(pattern, module)` | An API route, such as `{ GET: handler }`. |
| `actionModule(file, module)` | A `"use server"` module. `file` is relative to `app/`. |
| `formBody(values)` | Form values for `post()`, encoded like an HTML form. |

`post()` sends plain objects as JSON. Pass `FormData` or `URLSearchParams` to send a form.

## Documentation

See the [Kiln repository](https://github.com/kiln-js/kiln) for the full API reference and guides.

## Development

This repository is generated from the Kiln monorepo. Make changes there, then run `scripts/publish-repo.ps1` to publish them here. Report issues in this repository, and send pull requests to the monorepo.

## License

MIT

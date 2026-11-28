<h1 align="center">Kiln</h1>

<p align="center">
  <strong>File-based server-side rendering for React and Vite.</strong><br />
  Name a file, get a route. Choose how each page renders.
</p>

<p align="center">
  <a href="https://github.com/kiln-js/kiln">Source</a> ·
  <a href="https://github.com/kiln-js/kiln#readme">Documentation</a> ·
  <a href="https://www.npmjs.com/package/@kiln-js/cli">npm</a>
</p>

---

## What is Kiln

Kiln turns a directory of React components into a server-rendered app. The file tree is the route table, the filename chooses the rendering mode, and the build keeps server code out of the browser.

```text
app/pages/index.tsx             ->  /                universal (server render, then hydrate)
app/pages/about.server.tsx      ->  /about           server only, no client JavaScript
app/pages/dashboard.client.tsx  ->  /dashboard       browser only
app/pages/blog/[slug].tsx       ->  /blog/:slug      universal, with a loader
app/pages/docs/guide.md         ->  /docs/guide      Markdown page
```

## Quick start

```bash
bun add -g @kiln-js/cli
kiln create my-app
cd my-app
bun run dev
```

Open `http://localhost:3000`. Adding a file under `app/pages` adds a route, with no registration code.

## Principles

1. **The filesystem is the router.** `kiln routes` prints the same table the runtime uses.
2. **The filename chooses the rendering mode.** No central configuration decides it.
3. **Server code stays on the server.** Importing a `.server` module into browser code fails the build.
4. **Use the web platform.** Handlers take a standard `Request` and return a `Response`, so they run on Bun, Node, and edge runtimes.

## Packages

| Package | Purpose |
|---|---|
| [`@kiln-js/cli`](https://github.com/kiln-js/cli) | The `kiln` command: create, dev, build, start, routes, generate |
| [`@kiln-js/core`](https://github.com/kiln-js/core) | Route matching, composition, titles, `defineEnv`, and the build-time scanner |
| [`@kiln-js/server`](https://github.com/kiln-js/server) | Request handler, middleware, API routes, server actions, and the HTML shell |
| [`@kiln-js/testing`](https://github.com/kiln-js/testing) | Test helpers for routes, API routes, actions, and middleware |
| [`@kiln-js/db`](https://github.com/kiln-js/db) | Database adapter contracts, migrations, and an in-memory reference adapter |
| [`@kiln-js/images`](https://github.com/kiln-js/images) | Image optimisation: URLs, a route handler, and an `Image` component |
| [`@kiln-js/client`](https://github.com/kiln-js/client) | Hydration, client navigation, and `Link` |
| [`@kiln-js/vite-plugin`](https://github.com/kiln-js/vite-plugin) | Route table, title rewrite, and the server-only import guard for Vite |
| [`@kiln-js/md`](https://github.com/kiln-js/md) | Markdown pages with every tag styled by a component you control |
| [`@kiln-js/adapter-vercel`](https://github.com/kiln-js/adapter-vercel) | Vercel Edge output |

Install only what a project needs. Most apps use `cli`, `server`, and `client`.

## Configuration

Kiln's settings live in `kiln.config.ts`, at the project root. The CLI and the Vite plugin both read it.

```ts
import { defineConfig } from "@kiln-js/core";

export default defineConfig({
  pagesDir: "app/pages",
  apiDir: "app/api",
  appDir: "app",
  types: { output: ".kiln/routes.ts" }, // false turns off route types
});
```

Pages can set head tags with `<kiln:title>`, `<kiln:meta>` and `<kiln:head>`. The route types give typed links: `import { href } from "./.kiln/routes"`, then `href("/blog/:slug", { slug: "hello" })`. Run `kiln types` to regenerate them without starting the server.

## Status

Kiln is in the `0.x` series. Minor versions can change APIs, so pin versions in `package.json` and read the release notes before upgrading.

## Contributing

Development happens in the monorepo, `kiln-js/kiln`. Each package repository in this organization is generated from it, so send pull requests there. Report bugs in the repository of the package that has the problem.

## License

Released under the [MIT License](https://github.com/kiln-js/kiln/blob/main/LICENSE).

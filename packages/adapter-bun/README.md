# @kiln-js/adapter-bun

[![npm](https://img.shields.io/npm/v/%40kiln-js%2Fadapter-bun)](https://www.npmjs.com/package/@kiln-js/adapter-bun)
[![license](https://img.shields.io/npm/l/%40kiln-js%2Fadapter-bun)](LICENSE)

Bun standalone server output for the Kiln framework

Part of [Kiln](https://github.com/kiln-js/kiln), a file-based server-side rendering framework for React and Vite.

## Install

```bash
bun add -d @kiln-js/adapter-bun
```

## Usage

```ts
import { adaptBun } from "@kiln-js/adapter-bun";

await adaptBun({
  root: process.cwd(),
  clientOut: "dist/client",
  serverOut: "dist/server",
  clientRel: "app/client.tsx",
  port: 3000,
});
```

Then start the generated server:

```bash
bun dist/bun/server.mjs
```

`adaptBun` writes `dist/bun/server.mjs`, which serves static assets from `clientOut` via `Bun.file` (avoiding extra filesystem checks on HTML routes) and delegates all other requests to `createHandler` from `serverOut/server.js` using `Bun.serve`.

### Port precedence and configuration

When `dist/bun/server.mjs` is executed directly, the listening port resolves in order:

1. `process.env.PORT`
2. `server.port` in `.kiln/kiln.config.cjs` (if present)
3. The `port` option passed to `adaptBun` (defaults to `3000`)

You can also import `start(port?)` from `dist/bun/server.mjs` to start the server programmatically and receive the underlying `Bun.Server` instance.

## Requirements

Bun at runtime (for `Bun.serve` and `Bun.file`) and a Vite client manifest at `<clientOut>/.vite/manifest.json` alongside a built `<serverOut>/server.js` exporting `createHandler`.

## Documentation

See the [Kiln repository](https://github.com/kiln-js/kiln) for the full API reference and guides.

## Development

This repository is generated from the Kiln monorepo. Make changes there, then run `scripts/publish-repo.ps1` to publish them here. Report issues in this repository, and send pull requests to the monorepo.

## License

MIT
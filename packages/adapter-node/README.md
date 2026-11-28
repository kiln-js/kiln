# @kiln-js/adapter-node

[![npm](https://img.shields.io/npm/v/%40kiln-js%2Fadapter-node)](https://www.npmjs.com/package/@kiln-js%2Fadapter-node)
[![license](https://img.shields.io/npm/l/%40kiln-js%2Fadapter-node)](LICENSE)

Node.js standalone server output for the Kiln framework

Part of [Kiln](https://github.com/kiln-js/kiln), a file-based server-side rendering framework for React and Vite.

## Install

```bash
bun add -d @kiln-js/adapter-node
```

## Usage

```ts
import { adaptNode } from "@kiln-js/adapter-node";

await adaptNode({
  root: process.cwd(),
  clientOut: "dist/client",
  serverOut: "dist/server",
  clientRel: "app/client.tsx",
  port: 3000,
});
```

Then start the generated server:

```bash
node dist/node/server.mjs
```

`adaptNode` writes `dist/node/server.mjs`, which serves static assets from `clientOut` (with immutable caching for hashed `assets/` files, `ETag` / `304` support, and level-1 `gzip` compression for compressible responses over 1 KB) and delegates remaining requests to `createHandler` from `serverOut/server.js`.

### Port precedence and configuration

When `dist/node/server.mjs` is executed directly, the listening port resolves in order:

1. `process.env.PORT`
2. `server.port` in `.kiln/kiln.config.cjs` (if present)
3. The `port` option passed to `adaptNode` (defaults to `3000`)

You can also import `start(port?)` from `dist/node/server.mjs` to start the server programmatically and receive the underlying `http.Server` instance.

## Requirements

Node.js at runtime (with `node:http`, `node:fs`, `node:path`, `node:zlib`, `node:url`, and `node:module` support) and a Vite client manifest at `<clientOut>/.vite/manifest.json` alongside a built `<serverOut>/server.js` exporting `createHandler`.

## Documentation

See the [Kiln repository](https://github.com/kiln-js/kiln) for the full API reference and guides.

## Development

This repository is generated from the Kiln monorepo. Make changes there, then run `scripts/publish-repo.ps1` to publish them here. Report issues in this repository, and send pull requests to the monorepo.

## License

MIT
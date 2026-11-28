# @kiln-js/adapter-node

[![npm](https://img.shields.io/npm/v/%40kiln-js%2Fadapter-node)](https://www.npmjs.com/package/@kiln-js/adapter-node)
[![license](https://img.shields.io/npm/l/%40kiln-js%2Fadapter-node)](LICENSE)

Node.js production server for the Kiln framework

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

## Running the server

Start the generated server with `node dist/node/server.mjs`, or import `start(port?)` to run it programmatically.
Static assets are served from `clientOut` with `ETag`/`304` handling, immutable caching for hashed `assets/` files, and level-1 `gzip` compression for compressible payloads over 1 KB.
Port precedence is `process.env.PORT`, `server.port` in `.kiln/kiln.config.cjs`, then the `port` option (default `3000`).

## Documentation

See the [Kiln repository](https://github.com/kiln-js/kiln) for the full API reference and guides.

## Development

This repository is generated from the Kiln monorepo. Make changes there, then run `scripts/publish-repo.ps1` to publish them here. Report issues in this repository, and send pull requests to the monorepo.

## License

MIT

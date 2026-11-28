# @kiln-js/adapter-bun

[![npm](https://img.shields.io/npm/v/%40kiln-js%2Fadapter-bun)](https://www.npmjs.com/package/@kiln-js/adapter-bun)
[![license](https://img.shields.io/npm/l/%40kiln-js%2Fadapter-bun)](LICENSE)

Bun production server for the Kiln framework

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

## Running the server

Start the generated server with `bun dist/bun/server.mjs`, or import `start(port?)` to run it programmatically.
Port precedence is `process.env.PORT`, `server.port` in `.kiln/kiln.config.cjs`, then the `port` option (default `3000`).

## Documentation

See the [Kiln repository](https://github.com/kiln-js/kiln) for the full API reference and guides.

## Development

This repository is generated from the Kiln monorepo. Make changes there, then run `scripts/publish-repo.ps1` to publish them here. Report issues in this repository, and send pull requests to the monorepo.

## License

MIT

# @kiln-js/adapter-vercel

[![npm](https://img.shields.io/npm/v/%40kiln-js%2Fadapter-vercel)](https://www.npmjs.com/package/@kiln-js/adapter-vercel)
[![license](https://img.shields.io/npm/l/%40kiln-js%2Fadapter-vercel)](LICENSE)

Vercel Edge output for the Kiln framework

Part of [Kiln](https://github.com/kiln-js/kiln), a file-based server-side rendering framework for React and Vite.

## Install

```bash
bun add -d @kiln-js/adapter-vercel
```

## Usage

```ts
import { adaptVercel } from "@kiln-js/adapter-vercel";

await adaptVercel({
  root: process.cwd(),
  clientOut: "dist/client",
  serverOut: "dist/server",
  clientRel: "app/client.tsx",
});
```

## Requirements

Bun at build time, and the Edge runtime only. Edge functions cannot use Node built-ins such as `node:fs`.

## Documentation

See the [Kiln repository](https://github.com/kiln-js/kiln) for the full API reference and guides.

## Development

This repository is generated from the Kiln monorepo. Make changes there, then run `scripts/publish-repo.ps1` to publish them here. Report issues in this repository, and send pull requests to the monorepo.

## License

MIT

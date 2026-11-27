# @kiln-js/core

[![npm](https://img.shields.io/npm/v/%40kiln-js%2Fcore)](https://www.npmjs.com/package/@kiln-js/core)
[![license](https://img.shields.io/npm/l/%40kiln-js%2Fcore)](LICENSE)

Part of the Kiln framework.

Part of [Kiln](https://github.com/kiln-js/kiln), a file-based server-side rendering framework for React and Vite.

## Install

```bash
bun add @kiln-js/core
```

## Usage

```ts
import { matchRoute, defineEnv } from "@kiln-js/core";

const env = defineEnv({
  PORT: { type: "number", default: 3000 },
  API_KEY: "string",
});

const match = matchRoute(routes, "/blog/hello");
// match?.params -> { slug: "hello" }
```

## Build-time scanner

`@kiln-js/core/scan` exports `scanRoutes` and `scanApi`. They use Node file-system APIs, so call them only at build time or in tooling, never in browser code.

## Documentation

See the [Kiln repository](https://github.com/kiln-js/kiln) for the full API reference and guides.

## Development

This repository is generated from the Kiln monorepo. Make changes there, then run `scripts/publish-repo.ps1` to publish them here. Report issues in this repository, and send pull requests to the monorepo.

## License

MIT

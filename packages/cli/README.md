# @kiln-js/cli

[![npm](https://img.shields.io/npm/v/%40kiln-js%2Fcli)](https://www.npmjs.com/package/@kiln-js/cli)
[![license](https://img.shields.io/npm/l/%40kiln-js%2Fcli)](LICENSE)

Part of the Kiln framework.

Part of [Kiln](https://github.com/kiln-js/kiln), a file-based server-side rendering framework for React and Vite.

## Install

```bash
bun add -g @kiln-js/cli
```

## Usage

```bash
kiln create my-app
cd my-app
bun run dev
```

## Commands

| Command | Purpose |
|---|---|
| `kiln create [name]` | Scaffold a project |
| `kiln dev` | Dev server with SSR and hot reload |
| `kiln build [--target vercel]` | Production build |
| `kiln start` | Serve the production build |
| `kiln routes` | Print the route table |
| `kiln generate` | Create a page, API route, or layout |

Requires [Bun](https://bun.sh) 1.1 or later.

## Documentation

See the [Kiln repository](https://github.com/kiln-js/kiln) for the full API reference and guides.

## Development

This repository is generated from the Kiln monorepo. Make changes there, then run `scripts/publish-repo.ps1` to publish them here. Report issues in this repository, and send pull requests to the monorepo.

## License

MIT

# @kiln-js/md

[![npm](https://img.shields.io/npm/v/%40kiln-js%2Fmd)](https://www.npmjs.com/package/@kiln-js/md)
[![license](https://img.shields.io/npm/l/%40kiln-js%2Fmd)](LICENSE)

Markdown pages for Kiln with customizable tag components

Part of [Kiln](https://github.com/kiln-js/kiln), a file-based server-side rendering framework for React and Vite.

## Install

```bash
bun add -d @kiln-js/md
```

## Usage

```ts
import { defineConfig } from "vite";
import { md } from "@kiln-js/md";

export default defineConfig({
  plugins: [md({ dir: "app/pages", components: "app/markdown.tsx" })],
});
```

## Styling

Every Markdown tag is rendered by a component in the module you pass as `components`.
Tags you do not override render as plain HTML. Markdown files in `app/pages` become routes.

## Documentation

See the [Kiln repository](https://github.com/kiln-js/kiln) for the full API reference and guides.

## Development

This repository is generated from the Kiln monorepo. Make changes there, then run `scripts/publish-repo.ps1` to publish them here. Report issues in this repository, and send pull requests to the monorepo.

## License

MIT

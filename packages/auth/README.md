# @kiln-js/auth

[![npm](https://img.shields.io/npm/v/%40kiln-js%2Fauth)](https://www.npmjs.com/package/@kiln-js/auth)
[![license](https://img.shields.io/npm/l/%40kiln-js%2Fauth)](LICENSE)

Sessions, password and OAuth sign-in, and hooks for Kiln apps

Part of [Kiln](https://github.com/kiln-js/kiln), a file-based server-side rendering framework for React and Vite.

## Install

```bash
bun add @kiln-js/auth
```

## Usage

```ts
import { defineAuth } from "@kiln-js/auth";

export const auth = defineAuth({
  // Configure your authentication provider
});
```

## Authentication

Configure authentication using the providers and adapters supported by Kiln Auth.
See the Kiln documentation for setup instructions.

## Documentation

See the [Kiln repository](https://github.com/kiln-js/kiln) for the full API reference and guides.

## Development

This repository is generated from the Kiln monorepo. Make changes there, then run `scripts/publish-repo.ps1` to publish them here. Report issues in this repository, and send pull requests to the monorepo.

## License

MIT

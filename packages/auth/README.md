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
import { createAuth, memoryAdapter } from "@kiln-js/auth";

export const auth = createAuth({
  adapter: memoryAdapter(),
  session: { maxAgeDays: 30 },
  hooks: {
    onSignIn: (user) => console.log("signed in", user.email),
  },
});
```

## Features

Cookie sessions, password sign-in (`hashPassword`, `verifyPassword`), OAuth providers (`github`, `google`), and lifecycle hooks.
Use `memoryAdapter` for development and `sqliteAdapter` for storage, or implement the `AuthAdapter` contract for any other database.

## Documentation

See the [Kiln repository](https://github.com/kiln-js/kiln) for the full API reference and guides.

## Development

This repository is generated from the Kiln monorepo. Make changes there, then run `scripts/publish-repo.ps1` to publish them here. Report issues in this repository, and send pull requests to the monorepo.

## License

MIT

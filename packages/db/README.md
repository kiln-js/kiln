# @kiln-js/db

[![npm](https://img.shields.io/npm/v/%40kiln-js%2Fdb)](https://www.npmjs.com/package/@kiln-js/db)
[![license](https://img.shields.io/npm/l/%40kiln-js%2Fdb)](LICENSE)

Part of the Kiln framework.

Part of [Kiln](https://github.com/kiln-js/kiln), a file-based server-side rendering framework for React and Vite.

## Install

```bash
bun add @kiln-js/db
```

## Usage

```ts
import { v } from "@kiln-js/core";
import { createDatabaseClient, defineModel, MemoryDatabaseAdapter } from "@kiln-js/db";

const User = defineModel("users", {
  email: v.string(),
  name: v.string(),
});

export const db = createDatabaseClient(new MemoryDatabaseAdapter(), {
  slowQueryThresholdMs: 200,
});
```

## Adapters

`MemoryDatabaseAdapter` is meant for tests and prototypes. Use `createSqlAdapter` with a `SqlExecutor` to connect PostgreSQL, SQLite, or MySQL.
The client records query telemetry, flags slow queries, and exposes health checks.

## Documentation

See the [Kiln repository](https://github.com/kiln-js/kiln) for the full API reference and guides.

## Development

This repository is generated from the Kiln monorepo. Make changes there, then run `scripts/publish-repo.ps1` to publish them here. Report issues in this repository, and send pull requests to the monorepo.

## License

MIT

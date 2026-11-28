# `@kiln-js/db`

Database integration contracts, repository abstractions, and query telemetry for Kiln applications.

## Features

- **`DatabaseAdapter` & `TransactionClient`**: Unified contract across PostgreSQL, SQLite, Drizzle ORM, and in-memory stores.
- **`defineModel` & `RepositoryContract`**: Type-safe CRUD repository contracts with validation hooks.
- **Query Telemetry & Health Checks**: Automatic latency tracking, slow-query warnings, and connection health diagnostics.
- **`MigrationContract`**: Standardized schema migration runner interface.

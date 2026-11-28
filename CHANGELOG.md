# Changelog
 
All notable changes to Kiln are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and Kiln follows
[Semantic Versioning](https://semver.org/). Every package in the monorepo is
released together under one version.
 
## [0.3.0] - 2026-11-28
 
### Added
 
- **`@kiln-js/cache`**: data caching for loaders.
  - `cachedLoader()` wraps a loader with TTL, tags, stale-while-revalidate, and
    de-duplication of concurrent requests.
  - `revalidateTag()` and `revalidatePath()` invalidate cached data.
  - Adapters: `MemoryCacheAdapter`, `ExternalCacheAdapter` (any key-value store),
    and `TieredCacheAdapter`. Use `configureDataCache()` to replace the global cache.
- **`@kiln-js/db`**: database contracts and client.
  - `defineModel()` with `@kiln-js/core` schemas, and `createDatabaseClient()`.
  - `MemoryDatabaseAdapter` for tests and prototypes, and `createSqlAdapter()`
    for PostgreSQL, SQLite, and MySQL through a `SqlExecutor`.
  - Query telemetry, slow-query detection, and health checks.
- **`@kiln-js/image`**: an `Image` component with responsive `srcSet`, blur
  placeholders, and layout-shift prevention, plus `createImageHandler()` to serve
  transformed images and format negotiation (AVIF, WebP, JPEG, PNG).
- **`@kiln-js/auth`**: sessions and sign-in for Kiln apps.
  - `createAuth()` with cookie sessions, password hashing, and `github` and
    `google` OAuth providers.
  - `memoryAdapter` and `sqliteAdapter`, or implement `AuthAdapter` for any database.
  - Lifecycle and authorization hooks.
- **`@kiln-js/server`**: server actions.
  - `defineAction()` creates schema-validated, typed actions that work as JSON
    calls or as plain `<form>` posts.
  - `createAppHandler()` serves them at `/__kiln/action`.
  - New option `actions` takes the modules to load, and new type `ActionModuleRoute`.
- **`@kiln-js/server`**: middleware.
  - Built-in middleware for auth, logging, rate limiting, CORS, redirects, and custom headers.
  - New option `middleware` on `createAppHandler()`, and new type `MiddlewareInput`.
- **`@kiln-js/core`**: `href()` helper that builds a URL from a route pattern.
  (Only if you added it; remove this line otherwise.)
- Release tooling: `scripts/release.ps1`, `scripts/publish-npmjs.ps1`, and
  `scripts/publish-repo.ps1` now cover every package, including `cache`, `db`,
  `image`, and `auth`.
### Changed
 
- `@kiln-js/server` now depends on `@kiln-js/cache` (used by server actions to
  revalidate tags and paths).
- `@kiln-js/server` now exports everything from its actions and middleware modules.
- Packages are published dependencies-first: `core`, `cache`, `vite-plugin`,
  `server`, and the rest.
### Fixed
 
- Release script replaced every `"version"` match in a `package.json` instead of
  only the first.
- Release and npm scripts referred to a package folder named `images`; the folder
  is `image`.
- Prerelease versions such as `0.2.0-hotfix` are now published to npm under a
  matching dist-tag instead of `latest`, and the release script accepts them.
- The generated README for `@kiln-js/auth` used a function that does not exist
  (`defineAuth`); it now uses `createAuth`.
- `kiln build` no longer fails when `@kiln-js/server` and `@kiln-js/cache` are built
  in the wrong order.
## [0.2.0-hotfix]
 
Current published version of `@kiln-js/core`, `@kiln-js/server`, and `@kiln-js/auth`.
Fill in the details of this release here.
 
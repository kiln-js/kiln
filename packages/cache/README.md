# `@kiln-js/cache`

Framework-level data cache system for Kiln server loaders and actions.

## Features

- **Cache loader responses** with `cachedLoader` and `DataCache`
- **Time-based expiration** (`ttl` in seconds, plus `staleWhileRevalidate`)
- **Tag-based invalidation** (`revalidateTag`, `revalidatePath`)
- **Request deduplication** (collapses concurrent identical loader executions into a single in-flight promise)
- **Pluggable adapters**: `MemoryCacheAdapter`, `ExternalCacheAdapter`, and `TieredCacheAdapter`

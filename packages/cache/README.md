# @kiln-js/cache

[![npm](https://img.shields.io/npm/v/%40kiln-js%2Fcache)](https://www.npmjs.com/package/@kiln-js/cache)
[![license](https://img.shields.io/npm/l/%40kiln-js%2Fcache)](LICENSE)

Part of the Kiln framework.

Part of [Kiln](https://github.com/kiln-js/kiln), a file-based server-side rendering framework for React and Vite.

## Install

```bash
bun add @kiln-js/cache
```

## Usage

```ts
import { cachedLoader, revalidateTag } from "@kiln-js/cache";

export const loader = cachedLoader(
  async ({ params }) => fetchPost(params.slug),
  { ttl: 60, tags: ["posts"] }
);

// After a write, invalidate everything tagged "posts".
await revalidateTag("posts");
```

## Adapters

`MemoryCacheAdapter` is the default. Use `ExternalCacheAdapter` to back the cache with a key-value store, or `TieredCacheAdapter` to layer both.
Pass an adapter to `configureDataCache` to replace the global cache.
Concurrent requests for the same key are deduplicated, and `staleWhileRevalidate` is supported.

## Documentation

See the [Kiln repository](https://github.com/kiln-js/kiln) for the full API reference and guides.

## Development

This repository is generated from the Kiln monorepo. Make changes there, then run `scripts/publish-repo.ps1` to publish them here. Report issues in this repository, and send pull requests to the monorepo.

## License

MIT

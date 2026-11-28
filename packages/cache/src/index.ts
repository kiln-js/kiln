// packages/cache/src/index.ts
// Framework-level data cache system for Kiln server loaders:
// - Cache loader responses
// - Time-based expiration (TTL + stale-while-revalidate)
// - Tag-based invalidation & path-based invalidation
// - Request deduplication for concurrent in-flight requests
// - In-memory and external cache adapters (Redis/KV/Postgres compatible)

export interface CacheEntry<T = unknown> {
  key: string;
  value: T;
  tags: string[];
  path?: string;
  createdAt: number;
  expiresAt: number;
  staleUntil?: number;
  hits: number;
  adapter: string;
}

export interface CacheSetOptions {
  /** Time-to-live in seconds (default: 60) */
  ttl?: number;
  /** Additional seconds after expiration during which stale data can be served while revalidating in background */
  staleWhileRevalidate?: number;
  /** Cache tags for targeted invalidation via revalidateTag() */
  tags?: string[];
  /** Associated route path for revalidatePath() */
  path?: string;
}

export interface CacheStatsSnapshot {
  adapter: string;
  size: number;
  hits: number;
  misses: number;
  dedupedHits: number;
  invalidations: number;
  evictions: number;
  inFlightCount: number;
  tags: Record<string, string[]>;
}

export interface CacheAdapter {
  readonly name: string;
  get<T = unknown>(key: string): Promise<CacheEntry<T> | null>;
  set<T = unknown>(key: string, value: T, options?: CacheSetOptions): Promise<CacheEntry<T>>;
  delete(key: string): Promise<boolean>;
  clear(): Promise<void>;
  invalidateTag(tag: string): Promise<string[]>;
  invalidatePath(pathPrefix: string): Promise<string[]>;
  entries(): Promise<CacheEntry[]>;
  stats(): Promise< Omit<CacheStatsSnapshot, "dedupedHits" | "inFlightCount"> >;
}

export interface MemoryCacheOptions {
  maxEntries?: number;
  defaultTtl?: number;
}

export class MemoryCacheAdapter implements CacheAdapter {
  readonly name = "memory";
  private store = new Map<string, CacheEntry>();
  private tagIndex = new Map<string, Set<string>>();
  private maxEntries: number;
  private defaultTtl: number;
  private hitCount = 0;
  private missCount = 0;
  private invalidationCount = 0;
  private evictionCount = 0;

  constructor(options: MemoryCacheOptions = {}) {
    this.maxEntries = options.maxEntries ?? 500;
    this.defaultTtl = options.defaultTtl ?? 60;
  }

  async get<T = unknown>(key: string): Promise<CacheEntry<T> | null> {
    const entry = this.store.get(key);
    if (!entry) {
      this.missCount++;
      return null;
    }

    const now = Date.now();
    const hardLimit = entry.staleUntil ?? entry.expiresAt;
    if (now > hardLimit) {
      await this.delete(key);
      this.missCount++;
      return null;
    }

    entry.hits++;
    this.hitCount++;
    // Refresh LRU order
    this.store.delete(key);
    this.store.set(key, entry);
    return entry as CacheEntry<T>;
  }

  async set<T = unknown>(key: string, value: T, options: CacheSetOptions = {}): Promise<CacheEntry<T>> {
    if (this.store.size >= this.maxEntries && !this.store.has(key)) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey) {
        await this.delete(oldestKey);
        this.evictionCount++;
      }
    }

    const now = Date.now();
    const ttlSeconds = options.ttl ?? this.defaultTtl;
    const expiresAt = now + Math.max(0, ttlSeconds) * 1000;
    const staleUntil =
      options.staleWhileRevalidate && options.staleWhileRevalidate > 0
        ? expiresAt + options.staleWhileRevalidate * 1000
        : undefined;
    const tags = Array.from(new Set(options.tags ?? []));

    const entry: CacheEntry<T> = {
      key,
      value,
      tags,
      path: options.path,
      createdAt: now,
      expiresAt,
      staleUntil,
      hits: 0,
      adapter: this.name,
    };

    this.store.set(key, entry);
    for (const tag of tags) {
      let set = this.tagIndex.get(tag);
      if (!set) {
        set = new Set<string>();
        this.tagIndex.set(tag, set);
      }
      set.add(key);
    }

    return entry;
  }

  async delete(key: string): Promise<boolean> {
    const existing = this.store.get(key);
    if (!existing) return false;
    this.store.delete(key);
    for (const tag of existing.tags) {
      const set = this.tagIndex.get(tag);
      if (set) {
        set.delete(key);
        if (set.size === 0) this.tagIndex.delete(tag);
      }
    }
    return true;
  }

  async clear(): Promise<void> {
    this.store.clear();
    this.tagIndex.clear();
  }

  async invalidateTag(tag: string): Promise<string[]> {
    const keys = Array.from(this.tagIndex.get(tag) ?? []);
    for (const key of keys) {
      await this.delete(key);
    }
    this.tagIndex.delete(tag);
    this.invalidationCount += keys.length;
    return keys;
  }

  async invalidatePath(pathPrefix: string): Promise<string[]> {
    const removed: string[] = [];
    for (const [key, entry] of this.store.entries()) {
      if (
        (entry.path && (entry.path === pathPrefix || entry.path.startsWith(pathPrefix))) ||
        key.startsWith(`path:${pathPrefix}`)
      ) {
        await this.delete(key);
        removed.push(key);
      }
    }
    this.invalidationCount += removed.length;
    return removed;
  }

  async entries(): Promise<CacheEntry[]> {
    const now = Date.now();
    const valid: CacheEntry[] = [];
    for (const [key, entry] of this.store.entries()) {
      const limit = entry.staleUntil ?? entry.expiresAt;
      if (now <= limit) {
        valid.push(entry);
      } else {
        await this.delete(key);
      }
    }
    return valid;
  }

  async stats() {
    const currentEntries = await this.entries();
    const tags: Record<string, string[]> = {};
    for (const [tag, keys] of this.tagIndex.entries()) {
      if (keys.size > 0) tags[tag] = Array.from(keys);
    }
    return {
      adapter: this.name,
      size: currentEntries.length,
      hits: this.hitCount,
      misses: this.missCount,
      invalidations: this.invalidationCount,
      evictions: this.evictionCount,
      tags,
    };
  }
}

export interface ExternalKeyValueStore {
  name?: string;
  get(key: string): Promise<string | null>;
  set(key: string, serialized: string, ttlSeconds?: number): Promise<void>;
  del(key: string): Promise<boolean | number>;
  keys?(pattern?: string): Promise<string[]>;
}

/**
 * ExternalCacheAdapter bridges external stores (Redis, Upstash, PostgreSQL KV, Cloudflare KV)
 * to the standard Kiln CacheAdapter interface with full tag and path invalidation support.
 */
export class ExternalCacheAdapter implements CacheAdapter {
  readonly name: string;
  private store: ExternalKeyValueStore;
  private keyIndex = new Set<string>();
  private tagIndex = new Map<string, Set<string>>();
  private hitCount = 0;
  private missCount = 0;
  private invalidationCount = 0;

  constructor(store: ExternalKeyValueStore) {
    this.store = store;
    this.name = store.name ?? "external-kv";
  }

  async get<T = unknown>(key: string): Promise<CacheEntry<T> | null> {
    const raw = await this.store.get(key);
    if (!raw) {
      this.missCount++;
      return null;
    }
    try {
      const entry = JSON.parse(raw) as CacheEntry<T>;
      const now = Date.now();
      const hardLimit = entry.staleUntil ?? entry.expiresAt;
      if (now > hardLimit) {
        await this.delete(key);
        this.missCount++;
        return null;
      }
      entry.hits = (entry.hits ?? 0) + 1;
      this.hitCount++;
      const remainingSeconds = Math.max(1, Math.ceil((hardLimit - now) / 1000));
      await this.store.set(key, JSON.stringify(entry), remainingSeconds);
      return entry;
    } catch {
      this.missCount++;
      return null;
    }
  }

  async set<T = unknown>(key: string, value: T, options: CacheSetOptions = {}): Promise<CacheEntry<T>> {
    const now = Date.now();
    const ttlSeconds = options.ttl ?? 60;
    const swrSeconds = options.staleWhileRevalidate ?? 0;
    const expiresAt = now + Math.max(0, ttlSeconds) * 1000;
    const staleUntil = swrSeconds > 0 ? expiresAt + swrSeconds * 1000 : undefined;
    const tags = Array.from(new Set(options.tags ?? []));

    const entry: CacheEntry<T> = {
      key,
      value,
      tags,
      path: options.path,
      createdAt: now,
      expiresAt,
      staleUntil,
      hits: 0,
      adapter: this.name,
    };

    await this.store.set(key, JSON.stringify(entry), ttlSeconds + swrSeconds);
    this.keyIndex.add(key);
    for (const tag of tags) {
      let set = this.tagIndex.get(tag);
      if (!set) {
        set = new Set<string>();
        this.tagIndex.set(tag, set);
      }
      set.add(key);
    }
    return entry;
  }

  async delete(key: string): Promise<boolean> {
    this.keyIndex.delete(key);
    for (const [tag, set] of this.tagIndex.entries()) {
      set.delete(key);
      if (set.size === 0) this.tagIndex.delete(tag);
    }
    const res = await this.store.del(key);
    return Boolean(res);
  }

  async clear(): Promise<void> {
    const allKeys = this.store.keys ? await this.store.keys() : Array.from(this.keyIndex);
    for (const k of allKeys) {
      await this.store.del(k);
    }
    this.keyIndex.clear();
    this.tagIndex.clear();
  }

  async invalidateTag(tag: string): Promise<string[]> {
    const keys = Array.from(this.tagIndex.get(tag) ?? []);
    for (const key of keys) {
      await this.delete(key);
    }
    this.tagIndex.delete(tag);
    this.invalidationCount += keys.length;
    return keys;
  }

  async invalidatePath(pathPrefix: string): Promise<string[]> {
    const current = await this.entries();
    const removed: string[] = [];
    for (const entry of current) {
      if (
        (entry.path && (entry.path === pathPrefix || entry.path.startsWith(pathPrefix))) ||
        entry.key.startsWith(`path:${pathPrefix}`)
      ) {
        await this.delete(entry.key);
        removed.push(entry.key);
      }
    }
    this.invalidationCount += removed.length;
    return removed;
  }

  async entries(): Promise<CacheEntry[]> {
    const keys = this.store.keys ? await this.store.keys() : Array.from(this.keyIndex);
    const out: CacheEntry[] = [];
    const now = Date.now();
    for (const key of keys) {
      const raw = await this.store.get(key);
      if (!raw) continue;
      try {
        const parsed = JSON.parse(raw) as CacheEntry;
        const limit = parsed.staleUntil ?? parsed.expiresAt;
        if (now <= limit) out.push(parsed);
      } catch {
        // ignore malformed
      }
    }
    return out;
  }

  async stats() {
    const active = await this.entries();
    const tags: Record<string, string[]> = {};
    for (const [tag, keys] of this.tagIndex.entries()) {
      if (keys.size > 0) tags[tag] = Array.from(keys);
    }
    return {
      adapter: this.name,
      size: active.length,
      hits: this.hitCount,
      misses: this.missCount,
      invalidations: this.invalidationCount,
      evictions: 0,
      tags,
    };
  }
}

export class TieredCacheAdapter implements CacheAdapter {
  readonly name = "tiered(memory+external)";
  constructor(
    private readonly l1: MemoryCacheAdapter,
    private readonly l2: CacheAdapter
  ) {}

  async get<T = unknown>(key: string): Promise<CacheEntry<T> | null> {
    const fromL1 = await this.l1.get<T>(key);
    if (fromL1) return fromL1;
    const fromL2 = await this.l2.get<T>(key);
    if (fromL2) {
      const remainingSec = Math.max(1, Math.ceil((fromL2.expiresAt - Date.now()) / 1000));
      await this.l1.set(key, fromL2.value, {
        ttl: remainingSec,
        tags: fromL2.tags,
        path: fromL2.path,
      });
    }
    return fromL2;
  }

  async set<T = unknown>(key: string, value: T, options?: CacheSetOptions): Promise<CacheEntry<T>> {
    await this.l1.set(key, value, options);
    return this.l2.set(key, value, options);
  }

  async delete(key: string): Promise<boolean> {
    await this.l1.delete(key);
    return this.l2.delete(key);
  }

  async clear(): Promise<void> {
    await Promise.all([this.l1.clear(), this.l2.clear()]);
  }

  async invalidateTag(tag: string): Promise<string[]> {
    const [k1, k2] = await Promise.all([this.l1.invalidateTag(tag), this.l2.invalidateTag(tag)]);
    return Array.from(new Set([...k1, ...k2]));
  }

  async invalidatePath(pathPrefix: string): Promise<string[]> {
    const [k1, k2] = await Promise.all([this.l1.invalidatePath(pathPrefix), this.l2.invalidatePath(pathPrefix)]);
    return Array.from(new Set([...k1, ...k2]));
  }

  async entries(): Promise<CacheEntry[]> {
    return this.l2.entries();
  }

  async stats() {
    const s2 = await this.l2.stats();
    const s1 = await this.l1.stats();
    return {
      adapter: this.name,
      size: s2.size,
      hits: s1.hits + s2.hits,
      misses: s2.misses,
      invalidations: s2.invalidations,
      evictions: s1.evictions + s2.evictions,
      tags: s2.tags,
    };
  }
}

export interface LoaderCacheResult<T> {
  data: T;
  status: "HIT" | "MISS" | "STALE" | "DEDUPED";
  key: string;
  tags: string[];
  expiresAt: number;
  durationMs: number;
}

/**
 * DataCache coordinates loader caching, request deduplication, time-based expiration,
 * and tag/path invalidation across the Kiln server runtime.
 */
export class DataCache {
  private adapter: CacheAdapter;
  private inFlight = new Map<string, Promise<unknown>>();
  private dedupedHits = 0;

  constructor(adapter?: CacheAdapter) {
    this.adapter = adapter ?? new MemoryCacheAdapter();
  }

  getAdapter(): CacheAdapter {
    return this.adapter;
  }

  setAdapter(adapter: CacheAdapter): void {
    this.adapter = adapter;
  }

  /**
   * Deduplicates concurrent executions for the same key and caches the resolved value.
   */
  async load<T>(
    key: string,
    fetcher: () => Promise<T>,
    options: CacheSetOptions & { forceRefresh?: boolean } = {}
  ): Promise<LoaderCacheResult<T>> {
    const start = performance.now();

    if (!options.forceRefresh) {
      const cached = await this.adapter.get<T>(key);
      if (cached) {
        const now = Date.now();
        const isStale = now > cached.expiresAt;
        if (isStale && cached.staleUntil && now <= cached.staleUntil) {
          // Serve stale immediately and trigger background revalidation
          void this.revalidateInBackground(key, fetcher, options);
          return {
            data: cached.value,
            status: "STALE",
            key,
            tags: cached.tags,
            expiresAt: cached.expiresAt,
            durationMs: Math.round((performance.now() - start) * 100) / 100,
          };
        }

        return {
          data: cached.value,
          status: "HIT",
          key,
          tags: cached.tags,
          expiresAt: cached.expiresAt,
          durationMs: Math.round((performance.now() - start) * 100) / 100,
        };
      }
    }

    // Request deduplication: if an identical key is currently in flight, share its Promise!
    const existingFlight = this.inFlight.get(key) as Promise<CacheEntry<T>> | undefined;
    if (existingFlight) {
      this.dedupedHits++;
      const entry = await existingFlight;
      return {
        data: entry.value,
        status: "DEDUPED",
        key,
        tags: entry.tags,
        expiresAt: entry.expiresAt,
        durationMs: Math.round((performance.now() - start) * 100) / 100,
      };
    }

    const flightPromise = (async () => {
      try {
        const freshValue = await fetcher();
        return await this.adapter.set<T>(key, freshValue, options);
      } finally {
        this.inFlight.delete(key);
      }
    })();

    this.inFlight.set(key, flightPromise);
    const stored = await flightPromise;

    return {
      data: stored.value,
      status: "MISS",
      key,
      tags: stored.tags,
      expiresAt: stored.expiresAt,
      durationMs: Math.round((performance.now() - start) * 100) / 100,
    };
  }

  private async revalidateInBackground<T>(
    key: string,
    fetcher: () => Promise<T>,
    options: CacheSetOptions
  ): Promise<void> {
    if (this.inFlight.has(key)) return;
    const p = (async () => {
      try {
        const fresh = await fetcher();
        await this.adapter.set(key, fresh, options);
      } finally {
        this.inFlight.delete(key);
      }
    })();
    this.inFlight.set(key, p);
    await p;
  }

  async revalidateTag(tag: string): Promise<string[]> {
    return this.adapter.invalidateTag(tag);
  }

  async revalidatePath(pathPrefix: string): Promise<string[]> {
    return this.adapter.invalidatePath(pathPrefix);
  }

  async delete(key: string): Promise<boolean> {
    return this.adapter.delete(key);
  }

  async clear(): Promise<void> {
    this.inFlight.clear();
    await this.adapter.clear();
  }

  async entries(): Promise<CacheEntry[]> {
    return this.adapter.entries();
  }

  async stats(): Promise<CacheStatsSnapshot> {
    const base = await this.adapter.stats();
    return {
      ...base,
      dedupedHits: this.dedupedHits,
      inFlightCount: this.inFlight.size,
    };
  }
}

// Global singleton data cache for the Kiln runtime
const GLOBAL_CACHE_KEY = "__KILN_DATA_CACHE__";

export function getGlobalDataCache(): DataCache {
  const g = globalThis as Record<string, unknown>;
  if (!g[GLOBAL_CACHE_KEY]) {
    g[GLOBAL_CACHE_KEY] = new DataCache(new MemoryCacheAdapter());
  }
  return g[GLOBAL_CACHE_KEY] as DataCache;
}

export function configureDataCache(adapter: CacheAdapter): DataCache {
  const cache = getGlobalDataCache();
  cache.setAdapter(adapter);
  return cache;
}

export function createDataCache(adapter?: CacheAdapter): DataCache {
  return new DataCache(adapter);
}

export async function revalidateTag(tag: string): Promise<string[]> {
  return getGlobalDataCache().revalidateTag(tag);
}

export async function revalidatePath(pathPrefix: string): Promise<string[]> {
  return getGlobalDataCache().revalidatePath(pathPrefix);
}

export interface CachedLoaderConfig<Ctx = { params: Record<string, string>; request: Request }>
  extends CacheSetOptions {
  key?: string | ((ctx: Ctx) => string);
}

/**
 * Wraps any Kiln server loader with automatic caching, TTL expiration,
 * tag registration, and concurrent request deduplication.
 */
export function cachedLoader<
  Ctx extends { params: Record<string, string>; request: Request },
  Result
>(
  loaderFn: (ctx: Ctx) => Promise<Result> | Result,
  config: CachedLoaderConfig<Ctx> = {},
  cacheInstance?: DataCache
): (ctx: Ctx) => Promise<Result> {
  const cache = cacheInstance ?? getGlobalDataCache();
  return async (ctx: Ctx): Promise<Result> => {
    const url = new URL(ctx.request.url);
    const computedKey =
      typeof config.key === "function"
        ? config.key(ctx)
        : config.key ?? `loader:${url.pathname}${url.search}`;

    const res = await cache.load(
      computedKey,
      async () => await loaderFn(ctx),
      {
        ttl: config.ttl ?? 60,
        staleWhileRevalidate: config.staleWhileRevalidate,
        tags: config.tags ?? [],
        path: config.path ?? url.pathname,
      }
    );
    return res.data;
  };
}

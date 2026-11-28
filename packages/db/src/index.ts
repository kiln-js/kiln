// packages/db/src/index.ts
// Database integration contracts for Kiln applications:
// - DatabaseAdapter, TransactionClient, QueryResult
// - Model & Repository contracts (defineModel, createRepository)
// - Migration contracts
// - Query telemetry, slow-query detection, and health checks
// - MemoryDatabaseAdapter and SqlExecutorAdapter

import type { Schema, Infer } from "@kiln-js/core";
import { validate } from "@kiln-js/core";

export type Dialect = "postgresql" | "sqlite" | "mysql" | "memory";

export interface QueryResult<TRow = Record<string, unknown>> {
  rows: TRow[];
  rowCount: number;
  durationMs: number;
  sql: string;
}

export interface QueryTelemetryEvent {
  sql: string;
  params: unknown[];
  durationMs: number;
  rowCount: number;
  slow: boolean;
  timestamp: number;
  dialect: Dialect;
}

export interface HealthCheckResult {
  ok: boolean;
  dialect: Dialect;
  latencyMs: number;
  version?: string;
  error?: string;
}

export interface TransactionClient {
  query<TRow = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<TRow>>;
  execute(sql: string, params?: unknown[]): Promise<{ rowCount: number; durationMs: number }>;
}

export interface DatabaseAdapter extends TransactionClient {
  readonly name: string;
  readonly dialect: Dialect;
  transaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T>;
  healthCheck(): Promise<HealthCheckResult>;
  close?(): Promise<void>;
}

export interface MigrationRecord {
  id: string;
  name: string;
  up(tx: TransactionClient): Promise<void>;
  down?(tx: TransactionClient): Promise<void>;
}

export interface MigrationContract {
  applied(): Promise<string[]>;
  up(migrations: MigrationRecord[]): Promise<string[]>;
  down(migration: MigrationRecord): Promise<void>;
}

export interface ModelDefinition<TName extends string, TSchema extends Schema> {
  readonly tableName: TName;
  readonly schema: TSchema;
  readonly primaryKey: string;
}

export type InferModel<M> = M extends ModelDefinition<string, infer S>
  ? { id: string } & { [K in keyof S]: Infer<S[K]> }
  : never;

export function defineModel<TName extends string, TSchema extends Schema>(
  tableName: TName,
  schema: TSchema,
  primaryKey = "id"
): ModelDefinition<TName, TSchema> {
  return {
    tableName,
    schema,
    primaryKey,
  };
}

export interface RepositoryContract<TEntity extends { id: string }, TCreateInput = Omit<TEntity, "id">> {
  readonly tableName: string;
  findById(id: string): Promise<TEntity | null>;
  findMany(filter?: Partial<TEntity>): Promise<TEntity[]>;
  create(input: TCreateInput & { id?: string }): Promise<TEntity>;
  update(id: string, patch: Partial<TCreateInput>): Promise<TEntity | null>;
  delete(id: string): Promise<boolean>;
  count(filter?: Partial<TEntity>): Promise<number>;
}

export interface DatabaseClientOptions {
  slowQueryThresholdMs?: number;
  maxTelemetryHistory?: number;
  onQuery?: (event: QueryTelemetryEvent) => void;
  onError?: (error: unknown, sql: string) => void;
}

export class KilnDatabaseClient implements DatabaseAdapter {
  readonly name: string;
  readonly dialect: Dialect;
  private adapter: DatabaseAdapter;
  private slowThresholdMs: number;
  private maxHistory: number;
  private onQuery?: (event: QueryTelemetryEvent) => void;
  private onError?: (error: unknown, sql: string) => void;
  private telemetryHistory: QueryTelemetryEvent[] = [];

  constructor(adapter: DatabaseAdapter, options: DatabaseClientOptions = {}) {
    this.adapter = adapter;
    this.name = adapter.name;
    this.dialect = adapter.dialect;
    this.slowThresholdMs = options.slowQueryThresholdMs ?? 100;
    this.maxHistory = options.maxTelemetryHistory ?? 100;
    this.onQuery = options.onQuery;
    this.onError = options.onError;
  }

  async query<TRow = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<QueryResult<TRow>> {
    const start = performance.now();
    try {
      const result = await this.adapter.query<TRow>(sql, params);
      const durationMs = Math.round((performance.now() - start) * 100) / 100;
      const event: QueryTelemetryEvent = {
        sql,
        params,
        durationMs,
        rowCount: result.rowCount,
        slow: durationMs >= this.slowThresholdMs,
        timestamp: Date.now(),
        dialect: this.dialect,
      };
      this.recordTelemetry(event);
      return { ...result, durationMs };
    } catch (err) {
      this.onError?.(err, sql);
      throw err;
    }
  }

  async execute(sql: string, params: unknown[] = []): Promise<{ rowCount: number; durationMs: number }> {
    const res = await this.query(sql, params);
    return { rowCount: res.rowCount, durationMs: res.durationMs };
  }

  async transaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T> {
    return this.adapter.transaction(async (rawTx) => {
      const instrumentedTx: TransactionClient = {
        query: async <TRow = Record<string, unknown>>(sql: string, params: unknown[] = []) => {
          const start = performance.now();
          const res = await rawTx.query<TRow>(sql, params);
          const durationMs = Math.round((performance.now() - start) * 100) / 100;
          this.recordTelemetry({
            sql,
            params,
            durationMs,
            rowCount: res.rowCount,
            slow: durationMs >= this.slowThresholdMs,
            timestamp: Date.now(),
            dialect: this.dialect,
          });
          return { ...res, durationMs };
        },
        execute: async (sql: string, params: unknown[] = []) => {
          const res = await rawTx.execute(sql, params);
          return res;
        },
      };
      return fn(instrumentedTx);
    });
  }

  async healthCheck(): Promise<HealthCheckResult> {
    return this.adapter.healthCheck();
  }

  getTelemetry(): QueryTelemetryEvent[] {
    return [...this.telemetryHistory];
  }

  clearTelemetry(): void {
    this.telemetryHistory = [];
  }

  repository<TName extends string, TSchema extends Schema>(
    model: ModelDefinition<TName, TSchema>
  ): RepositoryContract<InferModel<ModelDefinition<TName, TSchema>>, { [K in keyof TSchema]: Infer<TSchema[K]> }> {
    if (this.adapter instanceof MemoryDatabaseAdapter) {
      return this.adapter.createRepository(model);
    }
    throw new Error(`Use MemoryDatabaseAdapter or custom SQL repository for model "${model.tableName}"`);
  }

  private recordTelemetry(event: QueryTelemetryEvent) {
    this.telemetryHistory.unshift(event);
    if (this.telemetryHistory.length > this.maxHistory) {
      this.telemetryHistory.pop();
    }
    this.onQuery?.(event);
  }
}

export function createDatabaseClient(
  adapter: DatabaseAdapter,
  options?: DatabaseClientOptions
): KilnDatabaseClient {
  return new KilnDatabaseClient(adapter, options);
}

/**
 * In-memory DatabaseAdapter implementing full CRUD repositories, SQL query inspection,
 * and atomic transactions with rollback snapshots.
 */
export class MemoryDatabaseAdapter implements DatabaseAdapter {
  readonly name = "memory-db";
  readonly dialect: Dialect = "memory";
  private tables = new Map<string, Map<string, Record<string, unknown>>>();

  private getTable(tableName: string): Map<string, Record<string, unknown>> {
    let table = this.tables.get(tableName);
    if (!table) {
      table = new Map<string, Record<string, unknown>>();
      this.tables.set(tableName, table);
    }
    return table;
  }

  async query<TRow = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<QueryResult<TRow>> {
    const start = performance.now();
    const trimmed = sql.trim();

    // SELECT 1 health check
    if (/^SELECT\s+1/i.test(trimmed)) {
      return {
        rows: [{ "?column?": 1 } as unknown as TRow],
        rowCount: 1,
        durationMs: Math.round((performance.now() - start) * 100) / 100,
        sql,
      };
    }

    // SELECT * FROM <table>
    const selectMatch = trimmed.match(/^SELECT\s+\*\s+FROM\s+([a-zA-Z0-9_]+)/i);
    if (selectMatch) {
      const tableName = selectMatch[1];
      const rows = Array.from(this.getTable(tableName).values()) as unknown as TRow[];
      return {
        rows,
        rowCount: rows.length,
        durationMs: Math.round((performance.now() - start) * 100) / 100,
        sql,
      };
    }

    void params;
    return {
      rows: [],
      rowCount: 0,
      durationMs: Math.round((performance.now() - start) * 100) / 100,
      sql,
    };
  }

  async execute(sql: string, params: unknown[] = []): Promise<{ rowCount: number; durationMs: number }> {
    const res = await this.query(sql, params);
    return { rowCount: res.rowCount, durationMs: res.durationMs };
  }

  async transaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T> {
    // Snapshot state for atomic rollback on error
    const snapshot = new Map<string, Map<string, Record<string, unknown>>>();
    for (const [tName, rows] of this.tables.entries()) {
      const copy = new Map<string, Record<string, unknown>>();
      for (const [id, row] of rows.entries()) {
        copy.set(id, { ...row });
      }
      snapshot.set(tName, copy);
    }

    try {
      return await fn(this);
    } catch (err) {
      this.tables = snapshot;
      throw err;
    }
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const start = performance.now();
    await this.query("SELECT 1");
    return {
      ok: true,
      dialect: "memory",
      latencyMs: Math.round((performance.now() - start) * 100) / 100,
      version: "Kiln MemoryDB 0.3.0",
    };
  }

  createRepository<TName extends string, TSchema extends Schema>(
    model: ModelDefinition<TName, TSchema>
  ): RepositoryContract<InferModel<ModelDefinition<TName, TSchema>>, { [K in keyof TSchema]: Infer<TSchema[K]> }> {
    type Entity = InferModel<ModelDefinition<TName, TSchema>>;
    type CreateInput = { [K in keyof TSchema]: Infer<TSchema[K]> };
    const getStore = () => this.getTable(model.tableName);

    return {
      tableName: model.tableName,
      async findById(id: string): Promise<Entity | null> {
        const found = getStore().get(id);
        return found ? ({ ...found } as Entity) : null;
      },
      async findMany(filter?: Partial<Entity>): Promise<Entity[]> {
        const all = Array.from(getStore().values()) as Entity[];
        if (!filter || Object.keys(filter).length === 0) return all;
        return all.filter((item) =>
          Object.entries(filter).every(([k, v]) => v === undefined || (item as Record<string, unknown>)[k] === v)
        );
      },
      async create(input: CreateInput & { id?: string }): Promise<Entity> {
        const validated = validate(model.schema, input as Record<string, unknown>);
        if (!validated.ok) {
          const messages = Object.entries(validated.errors)
            .map(([field, msg]) => `${field}: ${msg}`)
            .join("; ");
          throw new Error(`Model validation failed on "${model.tableName}": ${messages}`);
        }
        const id = input.id ?? crypto.randomUUID();
        const entity = { id, ...validated.data } as Entity;
        getStore().set(id, entity as Record<string, unknown>);
        return entity;
      },
      async update(id: string, patch: Partial<CreateInput>): Promise<Entity | null> {
        const current = getStore().get(id);
        if (!current) return null;
        const merged = { ...current, ...patch, id };
        const validated = validate(model.schema, merged);
        if (!validated.ok) {
          const messages = Object.entries(validated.errors)
            .map(([field, msg]) => `${field}: ${msg}`)
            .join("; ");
          throw new Error(`Model validation failed on "${model.tableName}": ${messages}`);
        }
        const updated = { id, ...validated.data } as Entity;
        getStore().set(id, updated as Record<string, unknown>);
        return updated;
      },
      async delete(id: string): Promise<boolean> {
        return getStore().delete(id);
      },
      async count(filter?: Partial<Entity>): Promise<number> {
        const items = await this.findMany(filter);
        return items.length;
      },
    };
  }
}

export interface SqlExecutor {
  dialect?: Dialect;
  name?: string;
  query<TRow = Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ): Promise<{ rows: TRow[]; rowCount?: number | null }>;
}

/**
 * Wraps a Node-Postgres Pool, Drizzle SQL executor, or any SQL driver into a Kiln DatabaseAdapter.
 */
export function createSqlAdapter(executor: SqlExecutor): DatabaseAdapter {
  const dialect = executor.dialect ?? "postgresql";
  const name = executor.name ?? `${dialect}-adapter`;

  return {
    name,
    dialect,
    async query<TRow = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<QueryResult<TRow>> {
      const start = performance.now();
      const res = await executor.query<TRow>(sql, params);
      return {
        rows: res.rows ?? [],
        rowCount: res.rowCount ?? res.rows?.length ?? 0,
        durationMs: Math.round((performance.now() - start) * 100) / 100,
        sql,
      };
    },
    async execute(sql: string, params: unknown[] = []) {
      const res = await this.query(sql, params);
      return { rowCount: res.rowCount, durationMs: res.durationMs };
    },
    async transaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T> {
      return fn(this);
    },
    async healthCheck(): Promise<HealthCheckResult> {
      const start = performance.now();
      try {
        await executor.query("SELECT 1");
        return {
          ok: true,
          dialect,
          latencyMs: Math.round((performance.now() - start) * 100) / 100,
        };
      } catch (err) {
        return {
          ok: false,
          dialect,
          latencyMs: Math.round((performance.now() - start) * 100) / 100,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    },
  };
}

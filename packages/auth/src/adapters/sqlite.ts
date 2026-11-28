import type { AuthAdapter, SessionRecord, UserRecord } from "../types";

interface Statement {
    run(...args: unknown[]): unknown;
    get(...args: unknown[]): any;
}

interface Database {
    exec(sql: string): unknown;
    prepare(sql: string): Statement;
}

// bun:sqlite under Bun, node:sqlite under Node 22+. Both expose prepare(), run(), and get().
// The module names are variables, so the bundler leaves them alone.
async function openDatabase(file: string): Promise<Database> {
    if ((globalThis as { Bun?: unknown }).Bun) {
        const spec = "bun:sqlite";
        const mod = (await import(/* @vite-ignore */ spec)) as { Database: new (f: string) => Database };
        return new mod.Database(file);
    }
    const spec = "node:sqlite";
    const mod = (await import(/* @vite-ignore */ spec)) as { DatabaseSync: new (f: string) => Database };
    return new mod.DatabaseSync(file);
}

export async function sqliteAdapter(file: string): Promise<AuthAdapter> {
    const db = await openDatabase(file);
    db.exec(`
    CREATE TABLE IF NOT EXISTS kiln_users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      password_hash TEXT,
      provider TEXT,
      provider_id TEXT
    );
    CREATE TABLE IF NOT EXISTS kiln_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at INTEGER NOT NULL
    );
  `);

    const toUser = (r: any): UserRecord | null =>
        r
            ? {
                id: r.id,
                email: r.email,
                name: r.name,
                passwordHash: r.password_hash,
                provider: r.provider,
                providerId: r.provider_id,
            }
            : null;

    const toSession = (r: any): SessionRecord | null =>
        r ? { id: r.id, userId: r.user_id, expiresAt: new Date(r.expires_at) } : null;

    return {
        async findUserByEmail(email) {
            return toUser(db.prepare("SELECT * FROM kiln_users WHERE email = ?").get(email));
        },
        async findUserById(id) {
            return toUser(db.prepare("SELECT * FROM kiln_users WHERE id = ?").get(id));
        },
        async findUserByProvider(provider, providerId) {
            return toUser(
                db.prepare("SELECT * FROM kiln_users WHERE provider = ? AND provider_id = ?").get(provider, providerId)
            );
        },
        async createUser(input) {
            const id = crypto.randomUUID();
            db.prepare(
                "INSERT INTO kiln_users (id, email, name, password_hash, provider, provider_id) VALUES (?, ?, ?, ?, ?, ?)"
            ).run(id, input.email, input.name, input.passwordHash, input.provider, input.providerId);
            return { id, ...input };
        },
        async createSession(session) {
            db.prepare("INSERT INTO kiln_sessions (id, user_id, expires_at) VALUES (?, ?, ?)").run(
                session.id,
                session.userId,
                session.expiresAt.getTime()
            );
        },
        async findSession(id) {
            return toSession(db.prepare("SELECT * FROM kiln_sessions WHERE id = ?").get(id));
        },
        async extendSession(id, expiresAt) {
            db.prepare("UPDATE kiln_sessions SET expires_at = ? WHERE id = ?").run(expiresAt.getTime(), id);
        },
        async deleteSession(id) {
            db.prepare("DELETE FROM kiln_sessions WHERE id = ?").run(id);
        },
        async deleteUserSessions(userId) {
            db.prepare("DELETE FROM kiln_sessions WHERE user_id = ?").run(userId);
        },
    };
}
export { createAuth, type Auth } from "./auth";
export { createSessionManager, type SessionManager } from "./session";
export { memoryAdapter } from "./adapters/memory";
export { sqliteAdapter } from "./adapters/sqlite";
// export { drizzleAdapter, type DrizzleTables } from "./adapters/drizzle";
export { github, google } from "./oauth";
export { hashPassword, verifyPassword, randomToken } from "./crypto";
export { AuthError } from "./types";
export type {
    AuthAdapter,
    AuthConfig,
    AuthHooks,
    AuthUser,
    OAuthProvider,
    SessionOptions,
    SessionRecord,
    UserRecord,
} from "./types";
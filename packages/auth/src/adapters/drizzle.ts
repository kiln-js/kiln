// import { and, eq } from "drizzle-orm";
// import type { AuthAdapter } from "../types";

// // Works with any Drizzle database: Neon, Postgres, or SQLite.
// //
// // The tables must have these properties (the TypeScript names, not the column names):
// //   users:    id, email, name, passwordHash, provider, providerId
// //   sessions: id, userId, expiresAt
// export interface DrizzleTables {
//     users: any;
//     sessions: any;
// }

// export function drizzleAdapter(db: any, tables: DrizzleTables): AuthAdapter {
//     const { users, sessions } = tables;
//     const first = async (query: Promise<any[]>) => (await query)[0] ?? null;

//     return {
//         findUserByEmail: (email) => first(db.select().from(users).where(eq(users.email, email)).limit(1)),
//         findUserById: (id) => first(db.select().from(users).where(eq(users.id, id)).limit(1)),
//         findUserByProvider: (provider, providerId) =>
//             first(
//                 db
//                     .select()
//                     .from(users)
//                     .where(and(eq(users.provider, provider), eq(users.providerId, providerId)))
//                     .limit(1)
//             ),
//         createUser: async (input) => {
//             const [row] = await db
//                 .insert(users)
//                 .values({ ...input, id: crypto.randomUUID() })
//                 .returning();
//             return row;
//         },
//         createSession: async (session) => {
//             await db.insert(sessions).values(session);
//         },
//         findSession: (id) => first(db.select().from(sessions).where(eq(sessions.id, id)).limit(1)),
//         extendSession: async (id, expiresAt) => {
//             await db.update(sessions).set({ expiresAt }).where(eq(sessions.id, id));
//         },
//         deleteSession: async (id) => {
//             await db.delete(sessions).where(eq(sessions.id, id));
//         },
//         deleteUserSessions: async (userId) => {
//             await db.delete(sessions).where(eq(sessions.userId, userId));
//         },
//     };
// }
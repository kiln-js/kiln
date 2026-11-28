import type { AuthAdapter, SessionRecord, UserRecord } from "../types";

// For tests and local development. Data is lost when the process exits.
export function memoryAdapter(): AuthAdapter {
    const users = new Map<string, UserRecord>();
    const sessions = new Map<string, SessionRecord>();

    return {
        async findUserByEmail(email) {
            return [...users.values()].find((u) => u.email === email) ?? null;
        },
        async findUserById(id) {
            return users.get(id) ?? null;
        },
        async findUserByProvider(provider, providerId) {
            return [...users.values()].find((u) => u.provider === provider && u.providerId === providerId) ?? null;
        },
        async createUser(input) {
            const record: UserRecord = { id: crypto.randomUUID(), ...input };
            users.set(record.id, record);
            return record;
        },
        async createSession(session) {
            sessions.set(session.id, session);
        },
        async findSession(id) {
            return sessions.get(id) ?? null;
        },
        async extendSession(id, expiresAt) {
            const session = sessions.get(id);
            if (session) session.expiresAt = expiresAt;
        },
        async deleteSession(id) {
            sessions.delete(id);
        },
        async deleteUserSessions(userId) {
            for (const [id, s] of sessions) if (s.userId === userId) sessions.delete(id);
        },
    };
}
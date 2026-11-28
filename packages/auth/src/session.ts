import type { AuthAdapter, AuthUser, SessionOptions } from "./types";
import { randomToken, sha256 } from "./crypto";

const DAY_MS = 86_400_000;

export function createSessionManager(adapter: AuthAdapter, options: SessionOptions) {
    const name = options.cookieName ?? "kiln_session";
    const maxAgeMs = (options.maxAgeDays ?? 30) * DAY_MS;

    const cookie = (request: Request, value: string, maxAgeSeconds: number) => {
        const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
        return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`;
    };

    const tokenFrom = (request: Request): string | null => {
        for (const part of (request.headers.get("cookie") ?? "").split(";")) {
            const [key, ...rest] = part.trim().split("=");
            if (key === name) return rest.join("=");
        }
        return null;
    };

    return {
        cookieName: name,

        // Creates a session and returns the Set-Cookie value.
        async create(userId: string, request: Request): Promise<string> {
            const token = randomToken();
            const expiresAt = new Date(Date.now() + maxAgeMs);
            await adapter.createSession({ id: await sha256(token), userId, expiresAt });
            return cookie(request, token, Math.floor(maxAgeMs / 1000));
        },

        // Returns the signed-in user, or null. Extends the session once it is half used.
        async resolve(request: Request): Promise<{ user: AuthUser; expiresAt: Date } | null> {
            const token = tokenFrom(request);
            if (!token) return null;

            const session = await adapter.findSession(await sha256(token));
            if (!session) return null;

            if (session.expiresAt.getTime() < Date.now()) {
                await adapter.deleteSession(session.id);
                return null;
            }

            const user = await adapter.findUserById(session.userId);
            if (!user) return null;

            const publicUser: AuthUser = { id: user.id, email: user.email, name: user.name };
            const remaining = session.expiresAt.getTime() - Date.now();
            if (remaining < maxAgeMs / 2) {
                const expiresAt = new Date(Date.now() + maxAgeMs);
                await adapter.extendSession(session.id, expiresAt);
                return { user: publicUser, expiresAt };
            }
            return { user: publicUser, expiresAt: session.expiresAt };
        },

        // Deletes the session and returns a Set-Cookie value that clears the cookie.
        async destroy(request: Request): Promise<string> {
            const token = tokenFrom(request);
            if (token) await adapter.deleteSession(await sha256(token));
            return cookie(request, "", 0);
        },

        // Signs the user out everywhere, for example after a password change.
        async revokeAll(userId: string): Promise<void> {
            await adapter.deleteUserSessions(userId);
        },
    };
}

export type SessionManager = ReturnType<typeof createSessionManager>;
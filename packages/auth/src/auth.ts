import { HttpError } from "@kiln-js/core";
import { hashPassword, randomToken, verifyPassword } from "./crypto";
import { createSessionManager } from "./session";
import { AuthError, type AuthConfig, type AuthUser, type OAuthProvider, type UserRecord } from "./types";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const STATE_COOKIE = "kiln_oauth_state";

const toPublic = (u: UserRecord): AuthUser => ({ id: u.id, email: u.email, name: u.name });
const wantsJson = (r: Request) => (r.headers.get("accept") ?? "").includes("application/json");
const normalizeEmail = (value: unknown) => String(value ?? "").trim().toLowerCase();

function readCookie(request: Request, name: string): string | null {
    for (const part of (request.headers.get("cookie") ?? "").split(";")) {
        const [key, ...rest] = part.trim().split("=");
        if (key === name) return rest.join("=");
    }
    return null;
}

async function readBody(request: Request): Promise<Record<string, string>> {
    const type = request.headers.get("content-type") ?? "";
    if (type.includes("application/json")) {
        const json = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        return Object.fromEntries(Object.entries(json).map(([k, v]) => [k, String(v ?? "")]));
    }
    const form = await request.formData().catch(() => null);
    const out: Record<string, string> = {};
    if (form) {
        for (const [k, v] of form.entries()) if (typeof v === "string") out[k] = v;
    }
    return out;
}

async function exchangeCode(provider: OAuthProvider, code: string, redirectUri: string): Promise<string> {
    const res = await fetch(provider.tokenUrl, {
        method: "POST",
        headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
            client_id: provider.clientId,
            client_secret: provider.clientSecret,
            code,
            redirect_uri: redirectUri,
            grant_type: "authorization_code",
        }),
    });
    const json = (await res.json()) as { access_token?: string; error_description?: string };
    if (!json.access_token) throw new AuthError(502, json.error_description ?? "The provider did not return a token.");
    return json.access_token;
}

export function createAuth(config: AuthConfig) {
    const adapter = config.adapter;
    const sessions = createSessionManager(adapter, config.session ?? {});
    const hooks = config.hooks ?? {};
    const basePath = config.basePath ?? "/api/auth";
    const minLength = config.passwords?.minLength ?? 8;
    const redirects = {
        signedIn: "/",
        signedOut: "/",
        signIn: "/login",
        register: "/register",
        ...config.redirects,
    };
    const providers = new Map<string, OAuthProvider>((config.oauth ?? []).map((p) => [p.id, p]));

    const isHttps = (request: Request) => new URL(request.url).protocol === "https:";
    const stateCookie = (request: Request, value: string, maxAge: number) =>
        `${STATE_COOKIE}=${value}; Path=${basePath}; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${isHttps(request) ? "; Secure" : ""}`;
    const redirectUri = (request: Request, id: string) =>
        `${new URL(request.url).origin}${basePath}/oauth/${id}/callback`;

    // Form posts redirect. JSON clients get JSON.
    function succeed(request: Request, location: string, cookies: string[], json: unknown): Response {
        if (wantsJson(request)) {
            const headers = new Headers({ "content-type": "application/json" });
            for (const c of cookies) headers.append("set-cookie", c);
            return new Response(JSON.stringify(json), { status: 200, headers });
        }
        const headers = new Headers({ location });
        for (const c of cookies) headers.append("set-cookie", c);
        return new Response(null, { status: 303, headers });
    }

    function refuse(request: Request, error: AuthError, back: string): Response {
        if (wantsJson(request)) {
            return Response.json({ error: error.message, field: error.field }, { status: error.status });
        }
        return new Response(null, {
            status: 303,
            headers: { location: `${back}?error=${encodeURIComponent(error.message)}` },
        });
    }

    async function run(request: Request, back: string, action: () => Promise<Response>): Promise<Response> {
        try {
            return await action();
        } catch (err) {
            if (err instanceof AuthError) return refuse(request, err, back);
            throw err;
        }
    }

    async function signUp(request: Request): Promise<Response> {
        return run(request, redirects.register, async () => {
            const input = await readBody(request);
            const email = normalizeEmail(input.email);
            const name = (input.name ?? "").trim();
            const password = input.password ?? "";

            if (!EMAIL.test(email)) throw new AuthError(400, "Enter a valid email address.", "email");
            if (name.length < 2) throw new AuthError(400, "Name must be at least 2 characters.", "name");
            if (password.length < minLength) {
                throw new AuthError(400, `Password must be at least ${minLength} characters.`, "password");
            }
            if (await adapter.findUserByEmail(email)) {
                throw new AuthError(409, "That email is already registered.", "email");
            }

            try {
                await hooks.beforeSignUp?.({ email, name });
            } catch (err) {
                if (err instanceof AuthError) throw err;
                throw new AuthError(403, err instanceof Error ? err.message : "Sign-up was refused.");
            }

            const user = await adapter.createUser({
                email,
                name,
                passwordHash: await hashPassword(password),
                provider: null,
                providerId: null,
            });
            const pub = toPublic(user);
            await hooks.onSignUp?.(pub, "password");
            const cookie = await sessions.create(user.id, request);
            return succeed(request, redirects.signedIn, [cookie], { user: pub });
        });
    }

    async function signIn(request: Request): Promise<Response> {
        return run(request, redirects.signIn, async () => {
            const input = await readBody(request);
            const user = await adapter.findUserByEmail(normalizeEmail(input.email));
            // The same message for an unknown email and a wrong password, so the form can't list accounts.
            const valid = !!user?.passwordHash && (await verifyPassword(input.password ?? "", user.passwordHash));
            if (!user || !valid) throw new AuthError(401, "Invalid email or password.");

            const pub = toPublic(user);
            await hooks.onSignIn?.(pub, "password");
            const cookie = await sessions.create(user.id, request);
            return succeed(request, redirects.signedIn, [cookie], { user: pub });
        });
    }

    async function signOut(request: Request): Promise<Response> {
        const current = await sessions.resolve(request);
        const cookie = await sessions.destroy(request);
        await hooks.onSignOut?.(current?.user ?? null);
        return succeed(request, redirects.signedOut, [cookie], { ok: true });
    }

    function oauthStart(request: Request, id: string): Response {
        const provider = providers.get(id);
        if (!provider) return Response.json({ error: `Unknown provider ${id}` }, { status: 404 });

        const state = randomToken(16);
        const params = new URLSearchParams({
            client_id: provider.clientId,
            redirect_uri: redirectUri(request, id),
            response_type: "code",
            scope: provider.scope,
            state,
        });
        const headers = new Headers({ location: `${provider.authorizeUrl}?${params}` });
        headers.append("set-cookie", stateCookie(request, state, 600));
        return new Response(null, { status: 302, headers });
    }

    async function oauthCallback(request: Request, id: string): Promise<Response> {
        const provider = providers.get(id);
        if (!provider) return Response.json({ error: `Unknown provider ${id}` }, { status: 404 });

        const url = new URL(request.url);
        return run(request, redirects.signIn, async () => {
            const state = url.searchParams.get("state");
            if (!state || state !== readCookie(request, STATE_COOKIE)) {
                throw new AuthError(400, "Sign-in expired. Try again.");
            }
            const code = url.searchParams.get("code");
            if (!code) throw new AuthError(400, "Sign-in was cancelled.");

            const token = await exchangeCode(provider, code, redirectUri(request, id));
            const profile = await provider.profile(token);
            if (!profile) throw new AuthError(403, "Your provider account needs a verified email address.");

            let user = await adapter.findUserByProvider(id, profile.providerId);
            if (!user) {
                if (await adapter.findUserByEmail(profile.email)) {
                    // Linking by email would let anyone who controls that address take over the password account.
                    throw new AuthError(409, "An account with this email already exists. Sign in with your password.");
                }
                user = await adapter.createUser({
                    email: profile.email,
                    name: profile.name,
                    passwordHash: null,
                    provider: id,
                    providerId: profile.providerId,
                });
                await hooks.onSignUp?.(toPublic(user), `oauth:${id}`);
            }

            const pub = toPublic(user);
            await hooks.onSignIn?.(pub, `oauth:${id}`);
            const cookie = await sessions.create(user.id, request);
            return succeed(request, redirects.signedIn, [cookie, stateCookie(request, "", 0)], { user: pub });
        });
    }

    // The current session, or null. Calls the onSession hook.
    async function session(request: Request) {
        const current = await sessions.resolve(request);
        if (current) await hooks.onSession?.(current.user);
        return current;
    }

    // Throws a 401 HttpError when nobody is signed in. Loaders and actions can call it directly.
    async function requireUser(request: Request): Promise<AuthUser> {
        const current = await session(request);
        if (!current) throw new HttpError(401, "Sign in required");
        return current.user;
    }

    // Runs the authorize hook. Without one, any signed-in user is allowed.
    async function can(request: Request, action: string, resource?: unknown): Promise<boolean> {
        const user = (await session(request))?.user ?? null;
        if (hooks.authorize) return hooks.authorize(user, action, resource);
        return user !== null;
    }

    // Routes everything under basePath. Mount it from a catch-all API file:
    //   app/api/auth/[...action].ts  ->  return auth.route(request, params.action)
    async function route(request: Request, path: string): Promise<Response> {
        const parts = path.split("/").filter(Boolean);
        const [first, second, third] = parts;
        const method = request.method;

        if (parts.length === 1 && first === "session" && method === "GET") {
            const current = await session(request);
            return current
                ? Response.json({ user: current.user, expiresAt: current.expiresAt })
                : Response.json({ user: null }, { status: 401 });
        }
        if (parts.length === 1 && first === "signup") return method === "POST" ? signUp(request) : methodNotAllowed("POST");
        if (parts.length === 1 && first === "signin") return method === "POST" ? signIn(request) : methodNotAllowed("POST");
        if (parts.length === 1 && first === "signout") return method === "POST" ? signOut(request) : methodNotAllowed("POST");
        if (first === "oauth" && second && parts.length === 2) {
            return method === "GET" ? oauthStart(request, second) : methodNotAllowed("GET");
        }
        if (first === "oauth" && second && third === "callback" && parts.length === 3) {
            return method === "GET" ? oauthCallback(request, second) : methodNotAllowed("GET");
        }
        return Response.json({ error: "Not found" }, { status: 404 });
    }

    const methodNotAllowed = (allow: string) =>
        new Response("Method Not Allowed", { status: 405, headers: { allow } });

    // Signs the user out everywhere, for example after a password change.
    async function revokeSessions(userId: string): Promise<void> {
        await sessions.revokeAll(userId);
    }

    return {
        route,
        session,
        requireUser,
        can,
        revokeSessions,
        signUp,
        signIn,
        signOut,
        sessions,
        adapter,
    };
}

export type Auth = ReturnType<typeof createAuth>;
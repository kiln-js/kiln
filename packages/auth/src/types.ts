export interface AuthUser {
    id: string;
    email: string;
    name: string;
}

// Internal record, including credentials. Never send it to the browser.
export interface UserRecord extends AuthUser {
    passwordHash: string | null;
    provider: string | null;
    providerId: string | null;
}

export interface SessionRecord {
    id: string; // SHA-256 of the cookie token. The token itself is never stored.
    userId: string;
    expiresAt: Date;
}

// The storage contract. Implement these nine methods for any database.
export interface AuthAdapter {
    findUserByEmail(email: string): Promise<UserRecord | null>;
    findUserById(id: string): Promise<UserRecord | null>;
    findUserByProvider(provider: string, providerId: string): Promise<UserRecord | null>;
    createUser(input: {
        email: string;
        name: string;
        passwordHash: string | null;
        provider: string | null;
        providerId: string | null;
    }): Promise<UserRecord>;
    createSession(session: SessionRecord): Promise<void>;
    findSession(id: string): Promise<SessionRecord | null>;
    extendSession(id: string, expiresAt: Date): Promise<void>;
    deleteSession(id: string): Promise<void>;
    deleteUserSessions(userId: string): Promise<void>;
}

// Hooks run at each step. Throw an AuthError from beforeSignUp to refuse a sign-up.
export interface AuthHooks {
    beforeSignUp?(input: { email: string; name: string }): void | Promise<void>;
    onSignUp?(user: AuthUser, method: string): void | Promise<void>;
    onSignIn?(user: AuthUser, method: string): void | Promise<void>;
    onSignOut?(user: AuthUser | null): void | Promise<void>;
    onSession?(user: AuthUser): void | Promise<void>;
    // Decides whether the user may perform an action. Without this hook, any signed-in user may.
    authorize?(user: AuthUser | null, action: string, resource?: unknown): boolean | Promise<boolean>;
}

export interface OAuthProvider {
    id: string;
    clientId: string;
    clientSecret: string;
    authorizeUrl: string;
    tokenUrl: string;
    scope: string;
    // Returns the provider's user, or null when the email is missing or unverified.
    profile(accessToken: string): Promise<{ providerId: string; email: string; name: string } | null>;
}

export interface SessionOptions {
    cookieName?: string; // default "kiln_session"
    maxAgeDays?: number; // default 30
}

export interface AuthConfig {
    adapter: AuthAdapter;
    hooks?: AuthHooks;
    oauth?: OAuthProvider[];
    session?: SessionOptions;
    passwords?: { minLength?: number };
    // Path prefix for the auth routes. Default: "/api/auth".
    basePath?: string;
    redirects?: {
        signedIn?: string;
        signedOut?: string;
        signIn?: string;
        register?: string;
    };
}

export class AuthError extends Error {
    readonly status: number;
    readonly field?: string;

    constructor(status: number, message: string, field?: string) {
        super(message);
        this.name = "AuthError";
        this.status = status;
        this.field = field;
    }
}
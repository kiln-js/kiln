import type { OAuthProvider } from "./types";

// GitHub. Requires a verified primary email.
export function github(opts: { clientId: string; clientSecret: string }): OAuthProvider {
    return {
        id: "github",
        clientId: opts.clientId,
        clientSecret: opts.clientSecret,
        authorizeUrl: "https://github.com/login/oauth/authorize",
        tokenUrl: "https://github.com/login/oauth/access_token",
        scope: "read:user user:email",
        async profile(token) {
            const headers = {
                authorization: `Bearer ${token}`,
                accept: "application/vnd.github+json",
                "user-agent": "kiln-auth",
            };
            const user = (await (await fetch("https://api.github.com/user", { headers })).json()) as {
                id: number;
                login: string;
                name: string | null;
            };
            const emails = (await (await fetch("https://api.github.com/user/emails", { headers })).json()) as {
                email: string;
                primary: boolean;
                verified: boolean;
            }[];
            const primary = emails.find((e) => e.primary && e.verified);
            if (!primary) return null;
            return { providerId: String(user.id), email: primary.email.toLowerCase(), name: user.name ?? user.login };
        },
    };
}

// Google, through OpenID Connect. Requires a verified email.
export function google(opts: { clientId: string; clientSecret: string }): OAuthProvider {
    return {
        id: "google",
        clientId: opts.clientId,
        clientSecret: opts.clientSecret,
        authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
        tokenUrl: "https://oauth2.googleapis.com/token",
        scope: "openid email profile",
        async profile(token) {
            const info = (await (
                await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
                    headers: { authorization: `Bearer ${token}` },
                })
            ).json()) as { sub: string; email?: string; email_verified?: boolean; name?: string };
            if (!info.email || !info.email_verified) return null;
            return { providerId: info.sub, email: info.email.toLowerCase(), name: info.name ?? info.email };
        },
    };
}
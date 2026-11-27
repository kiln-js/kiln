// packages/client/src/client.tsx
import { hydrateRoot, createRoot } from "react-dom/client";
import { useState, type ComponentType, type AnchorHTMLAttributes } from "react";
import { matchRoute, compose, RouteProvider } from "@kiln-js/core";
import type { ClientRoute, KilnBoot } from "./types";
import { getInjectedRoutes } from "./routes";

interface Resolved {
    Page: ComponentType<any>;
    layouts: ComponentType<any>[];
    params: Record<string, string>;
    pathname: string;
    data: unknown;
}

let routes: ClientRoute[] = [];
let setCurrent: (r: Resolved) => void = () => { };

async function resolve(url: URL, data: unknown): Promise<Resolved> {
    const match = matchRoute(routes, url.pathname);
    if (!match?.route.load) throw new Error(`No client route for ${url.pathname}`);
    const [mod, ...layouts] = await Promise.all([
        match.route.load(),
        ...match.route.layouts.map((l) => l()),
    ]);
    return {
        Page: mod.default,
        layouts: layouts.map((m) => m.default),
        params: match.params,
        pathname: url.pathname,
        data,
    };
}

function App({ initial }: { initial: Resolved }) {
    const [current, set] = useState(initial);
    setCurrent = set;
    const { Page, layouts, params, pathname, data } = current;
    return (
        <RouteProvider value={{ pathname, params }}>
            {compose(<Page params={params} data={data} />, layouts)}
        </RouteProvider>
    );
}

export async function navigate(to: string, push = true) {
    const url = new URL(to, location.href);
    const match = matchRoute(routes, url.pathname);

    // Server-only pages aren't in the client bundle, so fall back to a full load.
    if (!match || match.route.mode === "server") {
        location.href = to;
        return;
    }

    const data =
        match.route.mode === "client"
            ? null
            : await fetch(`/__kiln/data?path=${encodeURIComponent(url.pathname)}`).then((r) => r.json());

    setCurrent(await resolve(url, data));
    if (push) history.pushState({}, "", to);
    window.scrollTo(0, 0);
}

export function Link(props: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
    return (
        <a
            {...props}
            onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                e.preventDefault();
                navigate(props.href);
            }}
        />
    );
}

export async function createClient(options: { routes?: ClientRoute[] } = {}) {
    routes = options.routes ?? getInjectedRoutes();

    return {
        async start() {
            window.addEventListener("popstate", () => navigate(location.pathname + location.search, false));

            const boot = window.__KILN__ ?? { mode: "universal", pattern: "", data: null };
            const container = document.getElementById("root")!;
            const initial = await resolve(new URL(location.href), boot.data);

            if (boot.mode === "client") createRoot(container).render(<App initial={initial} />);
            else hydrateRoot(container, <App initial={initial} />);
        },
    };
}
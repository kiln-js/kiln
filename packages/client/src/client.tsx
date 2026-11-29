import { createElement, useState, type AnchorHTMLAttributes, type ComponentType, type MouseEvent } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { compose, matchRoute, RouteProvider } from "@kiln-js/core";
import { ErrorBoundary } from "./error-boundary";
import { overlayActive, reportToOverlay, SERVER_ERROR_EVENT } from "./dev-overlay";
import { reportHydrationMismatch } from "./hydration-viewer";
import type { ClientRoute, KilnBoot } from "./types";

interface Loaded {
    Page: ComponentType<any>;
    layouts: ComponentType<any>[];
    params: Record<string, string>;
    pathname: string;
    data: unknown;
}

interface NavigateOptions {
    push?: boolean;
    scroll?: boolean;
    restoreY?: number;
}

interface RedirectPayload {
    redirect: string;
}

type IslandLoader = () => Promise<{ default: ComponentType<any> }>;

let routes: ClientRoute[] = [];
let setCurrent: (r: Loaded) => void = () => { };
let mounted = false;
let latestNavigation = 0;
let currentPath = "";
let defaultTitle = "";

// Loader results fetched ahead of time (on hover or focus). Each entry is used once.
const dataCache = new Map<string, Promise<unknown>>();

const isRedirect = (v: unknown): v is RedirectPayload =>
    typeof v === "object" && v !== null && typeof (v as RedirectPayload).redirect === "string";

// A failed loader request. In development the dev server attaches the overlay payload,
// so the error can open over the page the user is still looking at.
type LoaderError = Error & { overlay?: unknown };

async function loaderError(path: string, res: Response): Promise<LoaderError> {
    const error: LoaderError = new Error(`Loader request for ${path} failed with ${res.status}`);
    try {
        const body = (await res.json()) as { overlay?: unknown } | null;
        error.overlay = body?.overlay;
    } catch {
        // Not JSON, so there is nothing for the overlay to show.
    }
    return error;
}

function fetchData(path: string): Promise<unknown> {
    const request = fetch(`/__kiln/data?path=${encodeURIComponent(path)}`, {
        headers: { accept: "application/json" },
    }).then(async (res) => {
        if (!res.ok) throw await loaderError(path, res);
        return res.json();
    });
    request.catch(() => dataCache.delete(path));
    return request;
}

function takeData(path: string): Promise<unknown> {
    const cached = dataCache.get(path);
    if (cached) {
        dataCache.delete(path);
        return cached;
    }
    return fetchData(path);
}

function sameSiteUrl(to: string): URL | null {
    const url = new URL(to, location.href);
    return url.origin === location.origin ? url : null;
}

const isNavigable = (route: ClientRoute | undefined): route is ClientRoute =>
    !!route && !!route.load && route.mode !== "server";

async function resolve(url: URL, data: unknown): Promise<Loaded | null> {
    const match = matchRoute(routes, url.pathname);
    if (!match || !isNavigable(match.route)) return null;

    const [mod, ...layouts] = (await Promise.all([
        match.route.load!(),
        ...match.route.layouts.map((l) => l()),
    ])) as [{ default: ComponentType<any> }, ...{ default: ComponentType<any> }[]];

    return {
        Page: mod.default,
        layouts: layouts.map((m) => m.default),
        params: match.params,
        pathname: url.pathname,
        data,
    };
}

function App({ initial }: { initial: Loaded }) {
    const [current, set] = useState(initial);
    setCurrent = set;
    mounted = true;
    const { Page, layouts, params, pathname, data } = current;

    // Layouts stay outside the page boundary, so navigation keeps working when a page crashes.
    return (
        <ErrorBoundary>
            <RouteProvider value={{ pathname, params }}>
                {compose(
                    <ErrorBoundary key={pathname}>
                        <Page params={params} data={data} />
                    </ErrorBoundary>,
                    layouts
                )}
            </RouteProvider>
        </ErrorBoundary>
    );
}

function scrollToHash(hash: string) {
    if (!hash) return;
    requestAnimationFrame(() => {
        document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView();
    });
}

export async function navigate(to: string, options: NavigateOptions | boolean = {}) {
    const opts: NavigateOptions = typeof options === "boolean" ? { push: options } : options;
    const { push = true, scroll = true, restoreY } = opts;

    const url = sameSiteUrl(to);
    if (!url) {
        location.href = to;
        return;
    }

    // Islands-only pages have no client router, so navigation loads the page normally.
    if (!mounted) {
        location.href = url.href;
        return;
    }

    const id = ++latestNavigation;
    const match = matchRoute(routes, url.pathname);
    if (!match || !isNavigable(match.route)) {
        location.href = url.href;
        return;
    }

    const path = url.pathname + url.search;

    try {
        const data = match.route.mode === "client" ? null : await takeData(path);

        if (isRedirect(data)) {
            location.assign(data.redirect);
            return;
        }

        if (id !== latestNavigation) return;

        const next = await resolve(url, data);
        if (!next || id !== latestNavigation) return;

        if (push) {
            history.replaceState({ ...history.state, y: window.scrollY }, "");
            history.pushState({ y: 0 }, "", path + url.hash);
        }

        document.title = defaultTitle;
        setCurrent(next);
        currentPath = path;

        if (!push && restoreY !== undefined) window.scrollTo(0, restoreY);
        else if (scroll) window.scrollTo(0, 0);
        scrollToHash(url.hash);
    } catch (err) {
        console.error("[kiln] navigation failed", err);
        // Development: keep the page on screen and open the overlay over it.
        const payload = (err as LoaderError).overlay;
        if (payload && overlayActive()) {
            reportToOverlay(SERVER_ERROR_EVENT, payload);
            return;
        }
        location.href = url.href;
    }
}

function onPopState() {
    const path = location.pathname + location.search;
    if (path === currentPath) return;
    const y = (history.state as { y?: number } | null)?.y ?? 0;
    navigate(path, { push: false, restoreY: y });
}

export function prefetch(to: string) {
    const url = sameSiteUrl(to);
    if (!url) return;
    const match = matchRoute(routes, url.pathname);
    if (!match || !isNavigable(match.route)) return;

    void match.route.load!().catch(() => { });

    const path = url.pathname + url.search;
    if (match.route.mode !== "client" && !dataCache.has(path)) {
        dataCache.set(path, fetchData(path));
    }
}

export function invalidate(path?: string) {
    if (path) dataCache.delete(path);
    else dataCache.clear();
}

export interface LinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
    href: string;
}

function leavesApp(e: MouseEvent<HTMLAnchorElement>, href: string, target?: string, download?: unknown): boolean {
    if (e.defaultPrevented || e.button !== 0) return true;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return true;
    if (target && target !== "_self") return true;
    if (download) return true;
    const url = sameSiteUrl(href);
    if (!url) return true;
    if (url.pathname === location.pathname && url.search === location.search && url.hash) return true;
    return false;
}

export function Link({ href, onClick, onMouseEnter, onFocus, target, download, ...rest }: LinkProps) {
    return (
        <a
            {...rest}
            href={href}
            target={target}
            download={download}
            onMouseEnter={(e) => {
                onMouseEnter?.(e);
                prefetch(href);
            }}
            onFocus={(e) => {
                onFocus?.(e);
                prefetch(href);
            }}
            onClick={(e) => {
                onClick?.(e);
                if (leavesApp(e, href, target, download)) return;
                e.preventDefault();
                navigate(href);
            }}
        />
    );
}

function injectedRoutes(): ClientRoute[] {
    const injected = (globalThis as { __KILN_ROUTES__?: ClientRoute[] }).__KILN_ROUTES__;
    if (!injected) {
        throw new Error("No routes found. Pass createClient({ routes }) or run through the Kiln plugin.");
    }
    return injected;
}

// Hydrates each island on its own root. Only island code is loaded.
function hydrateIslands(): void {
    const registry = (globalThis as { __KILN_ISLANDS__?: Record<string, IslandLoader> }).__KILN_ISLANDS__ ?? {};

    document.querySelectorAll<HTMLElement>("[data-kiln-island]").forEach((node) => {
        const id = node.dataset.kilnIsland ?? "";
        const load = registry[id];
        if (!load) {
            console.warn(`[kiln] no client code for island ${id}`);
            return;
        }
        const serverHtml = node.innerHTML;

        load()
            .then(({ default: Component }) => {
                const props = JSON.parse(node.dataset.props || "{}") as Record<string, unknown>;
                hydrateRoot(node, createElement(Component, props), {
                    onRecoverableError: (error: unknown) => reportHydrationMismatch(serverHtml, node, error),
                });
            })
            .catch((err) => console.error(`[kiln] island ${id} failed to load`, err));
    });
}

export async function createClient(options: { routes?: ClientRoute[] } = {}) {
    routes = options.routes ?? injectedRoutes();

    return {
        async start() {
            defaultTitle = document.title;
            history.scrollRestoration = "manual";
            window.addEventListener("popstate", onPopState);

            const boot: KilnBoot = window.__KILN__ ?? { mode: "universal", pattern: "", data: null, islands: false };

            if (boot.islands) {
                hydrateIslands();
                return;
            }

            const url = new URL(location.href);
            currentPath = url.pathname + url.search;

            const initial = await resolve(url, boot.data);
            if (!initial) throw new Error(`No client page for ${url.pathname}`);

            const container = document.getElementById("root")!;
            const serverHtml = container.innerHTML;
            const tree = <App initial={initial} />;

            if (boot.mode === "client") {
                createRoot(container).render(tree);
            } else {
                hydrateRoot(container, tree, {
                    onRecoverableError: (error: unknown) => reportHydrationMismatch(serverHtml, container, error),
                });
            }
        },
    };
}
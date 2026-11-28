import type { ComponentType } from "react";

export type RenderMode = "universal" | "server" | "client";

export interface ClientRoute {
    pattern: string;
    mode: RenderMode;
    load: (() => Promise<{ default: ComponentType<any>; loader?: unknown }>) | null;
    layouts: (() => Promise<{ default: ComponentType<any> }>)[];
}

export interface KilnBoot {
    mode: RenderMode;
    pattern: string;
    data: unknown;
    // True when the page contains islands. Only the islands hydrate, not the page.
    islands?: boolean;
}

declare global {
    interface Window {
        __KILN__?: KilnBoot;
    }
}
// packages/client/src/types.ts
import type { ComponentType } from "react";

export type RenderMode = "universal" | "server" | "client";

export interface ClientRoute {
    pattern: string;
    mode: RenderMode;
    load: (() => Promise<{ default: ComponentType<any>; loader?: (...args: any[]) => unknown }>) | null;
    layouts: (() => Promise<{ default: ComponentType<any> }>)[];
}

export interface KilnBoot {
    mode: RenderMode;
    pattern: string;
    data: unknown;
}

declare global {
    interface Window {
        __KILN__?: KilnBoot;
    }
}
// Development only. The Kiln error overlay, served by the dev server, sets
// window.__kilnOverlay when it starts. In production nothing sets it, so the
// client keeps its normal fallbacks.

export const RENDER_ERROR_EVENT = "kiln:render-error";
export const SERVER_ERROR_EVENT = "kiln:server-error";

type OverlayWindow = Window & { __kilnOverlay?: boolean };

export function overlayActive(): boolean {
    return typeof window !== "undefined" && (window as OverlayWindow).__kilnOverlay === true;
}

export function reportToOverlay(event: string, detail: unknown): void {
    window.dispatchEvent(new CustomEvent(event, { detail }));
}

import type { ReactNode } from "react";

export interface Deferred<T> {
    read(): T;
}

// Starts a promise on the server. <Await> suspends until it settles, so the
// shell streams first and the slow part follows once it is ready.
// Use it on .server pages, which never hydrate.
export function defer<T>(promise: Promise<T>): Deferred<T> {
    let state: "pending" | "ok" | "error" = "pending";
    let value: T | undefined;
    let failure: unknown;
    const waiter = promise.then(
        (v) => {
            state = "ok";
            value = v;
        },
        (e) => {
            state = "error";
            failure = e;
        }
    );
    return {
        read() {
            if (state === "pending") throw waiter;
            if (state === "error") throw failure;
            return value as T;
        },
    };
}

export function Await<T>({ resource, children }: { resource: Deferred<T>; children: (value: T) => ReactNode }) {
    return <>{children(resource.read())}</>;
}
import { createContext, useContext, type ComponentType } from "react";

// Set by the server while a page renders. Each island adds its id, so the
// server knows whether the page needs island hydration.
export const IslandContext = createContext<Set<string> | null>(null);

// Wraps a component marked "use island". The wrapper renders a container the
// browser hydrates on its own, so the component's JavaScript loads separately.
export function island<P extends object>(id: string, Component: ComponentType<P>): ComponentType<P> {
    function Island(props: P) {
        const sink = useContext(IslandContext);
        sink?.add(id);
        return (
            <div data-kiln-island={id} data-props={JSON.stringify(props)}>
                <Component {...props} />
            </div>
        );
    }
    Island.displayName = `Island(${id})`;
    return Island;
}
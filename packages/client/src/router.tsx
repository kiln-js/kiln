// packages/client/src/router.tsx
import { createContext, useContext, type ReactNode } from "react";

interface RouteState {
    pathname: string;
    params: Record<string, string>;
}

const RouteContext = createContext<RouteState>({ pathname: "/", params: {} });

export function RouteProvider({ value, children }: { value: RouteState; children: ReactNode }) {
    return <RouteContext.Provider value={value}>{children}</RouteContext.Provider>;
}

export const usePathname = () => useContext(RouteContext).pathname;
export const useParams = () => useContext(RouteContext).params;
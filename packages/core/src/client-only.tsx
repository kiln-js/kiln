import { useEffect, useState, type ReactNode } from "react";

// False on the server and during hydration, true after the first browser render.
// Using it keeps the browser's first render identical to the server's HTML.
export function useIsClient(): boolean {
    const [isClient, setIsClient] = useState(false);
    useEffect(() => {
        setIsClient(true);
    }, []);
    return isClient;
}

// Renders children only in the browser. The server and the first browser render
// both show `fallback`, so hydration never mismatches.
export function ClientOnly({ children, fallback = null }: { children: ReactNode; fallback?: ReactNode }) {
    const isClient = useIsClient();
    return <>{isClient ? children : fallback}</>;
}
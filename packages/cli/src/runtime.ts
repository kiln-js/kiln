import http, { type IncomingMessage, type ServerResponse } from "node:http";

// Detected once at startup. Bun is used when present, otherwise Node.
export const runtime: "bun" | "node" = (globalThis as { Bun?: unknown }).Bun ? "bun" : "node";
export const nodeVersion = process.versions.node;

export interface RunningServer {
    port: number;
    stop(): void;
}

type Fetch = (request: Request) => Promise<Response>;

// Runs a Web-standard fetch handler on Bun.serve when Bun is available, otherwise on node:http.
export function serve(port: number, fetch: Fetch): RunningServer {
    if (runtime === "bun") {
        const bun = (globalThis as unknown as { Bun: { serve(o: { port: number; fetch: Fetch }): { stop(): void } } }).Bun;
        const server = bun.serve({ port, fetch });
        return { port, stop: () => server.stop() };
    }

    const server = http.createServer(async (req, res) => {
        try {
            await writeResponse(res, await fetch(await toRequest(req, port)));
        } catch (err) {
            console.error("[kiln] request failed", err);
            if (!res.headersSent) res.statusCode = 500;
            res.end("Internal Server Error");
        }
    });
    server.keepAliveTimeout = 72_000;
    server.headersTimeout = 75_000;
    server.on("connection", (socket) => socket.setNoDelay(true));
    server.listen(port);
    return { port, stop: () => server.close() };
}

async function toRequest(req: IncomingMessage, port: number): Promise<Request> {
    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
        if (value === undefined) continue;
        for (const v of Array.isArray(value) ? value : [value]) headers.append(key, v);
    }

    const method = req.method ?? "GET";
    const init: RequestInit = { method, headers };
    if (method !== "GET" && method !== "HEAD") {
        const chunks: Buffer[] = [];
        for await (const chunk of req) chunks.push(chunk as Buffer);
        init.body = Buffer.concat(chunks) as unknown as BodyInit;
    }
    return new Request(new URL(req.url ?? "/", `http://localhost:${port}`), init);
}

async function writeResponse(res: ServerResponse, response: Response): Promise<void> {
    res.statusCode = response.status;
    response.headers.forEach((value, key) => {
        if (key !== "set-cookie") res.setHeader(key, value);
    });
    const cookies = response.headers.getSetCookie?.() ?? [];
    if (cookies.length) res.setHeader("set-cookie", cookies);

    if (!response.body) {
        res.end();
        return;
    }
    // Written chunk by chunk, so streamed pages reach the browser early.
    const reader = response.body.getReader();
    for (; ;) {
        const { done, value } = await reader.read();
        if (done) break;
        res.write(value);
    }
    res.end();
}
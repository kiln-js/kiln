// Development only. When the server HTML and the first browser render differ, shows
// both side by side and highlights the lines that differ.

const DEV = (import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV === true;
let shown = false;

export function reportHydrationMismatch(serverHtml: string, container: Element, error: unknown): void {
    if (!DEV) return;
    console.warn("[kiln] hydration mismatch", error);
    if (shown) return;
    shown = true;
    // React re-renders the container after reporting, so read it once that has finished.
    setTimeout(() => showPanel(serverHtml, container.innerHTML, error), 0);
}

function lines(html: string): string[] {
    return html.replace(/></g, ">\n<").split("\n");
}

function el<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    text?: string,
    css?: Partial<CSSStyleDeclaration>
): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (css) Object.assign(node.style, css);
    return node;
}

function column(title: string, rows: string[], other: string[]): HTMLElement {
    const wrap = el("div", undefined, { minWidth: "0" });
    wrap.append(el("div", title, { color: "#8b949e", marginBottom: "6px", fontWeight: "600" }));
    const body = el("div", undefined, { whiteSpace: "pre-wrap", wordBreak: "break-all" });
    rows.forEach((row, i) => {
        const differs = row !== other[i];
        body.append(el("div", row || " ", differs ? { background: "rgba(248,81,73,0.22)" } : undefined));
    });
    wrap.append(body);
    return wrap;
}

function showPanel(serverHtml: string, clientHtml: string, error: unknown): void {
    document.querySelector("[data-kiln-hydration]")?.remove();
    const server = lines(serverHtml);
    const client = lines(clientHtml);

    const panel = el("div", undefined, {
        position: "fixed",
        left: "0",
        right: "0",
        bottom: "0",
        maxHeight: "50vh",
        overflow: "auto",
        zIndex: "2147483647",
        background: "#0e1116",
        color: "#e6edf3",
        font: "12px/1.5 ui-monospace, monospace",
        padding: "14px 18px",
        borderTop: "2px solid #f85149",
    });
    panel.setAttribute("data-kiln-hydration", "");

    const header = el("div", undefined, { display: "flex", gap: "12px", alignItems: "baseline", marginBottom: "8px" });
    header.append(el("strong", "Hydration mismatch", { color: "#ff7b72" }));
    header.append(el("span", error instanceof Error ? error.message : String(error), { color: "#8b949e", flex: "1" }));
    const close = el("button", "Close", { cursor: "pointer", background: "transparent", color: "#e6edf3", border: "1px solid #30363d", borderRadius: "6px", padding: "2px 10px" });
    close.onclick = () => panel.remove();
    header.append(close);

    panel.append(header);
    panel.append(
        el(
            "p",
            "Highlighted lines differ. The page shows the browser version. Common causes: Date.now(), Math.random(), toLocaleString(), or window checks during render.",
            { margin: "0 0 10px", color: "#8b949e" }
        )
    );

    const grid = el("div", undefined, { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px" });
    grid.append(column("Server HTML", server, client), column("Browser HTML", client, server));
    panel.append(grid);
    document.body.append(panel);
}
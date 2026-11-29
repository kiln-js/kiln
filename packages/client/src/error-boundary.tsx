import { Component, type ReactNode } from "react";
import { overlayActive, reportToOverlay, RENDER_ERROR_EVENT } from "./dev-overlay";

interface Props {
    children: ReactNode;
}

interface State {
    error: Error | null;
}

// Catches errors in one part of the tree. Kiln keys the page boundary by path,
// so navigating to another page clears the error.
//
// In development the overlay opens over the page, and the page keeps the render
// from before the error. React unmounts a failed subtree, so the boundary keeps
// the children it last committed and shows those under the overlay.
export class ErrorBoundary extends Component<Props, State> {
    state: State = { error: null };

    private lastGood: ReactNode = null;

    static getDerivedStateFromError(error: Error): State {
        return { error };
    }

    componentDidMount() {
        this.lastGood = this.props.children;
    }

    componentDidUpdate() {
        if (!this.state.error) this.lastGood = this.props.children;
    }

    componentDidCatch(error: Error) {
        console.error("[kiln] render error:", error);
        reportToOverlay(RENDER_ERROR_EVENT, error);
    }

    private reset = () => this.setState({ error: null });

    render() {
        if (!this.state.error) return this.props.children;
        if (overlayActive()) return this.lastGood;

        return (
            <div role="alert" style={{ padding: "2rem", fontFamily: "system-ui, sans-serif", maxWidth: "40rem" }}>
                <h1 style={{ fontSize: "1.5rem", margin: "0 0 0.5rem" }}>Something went wrong on this page</h1>
                <p style={{ opacity: 0.75 }}>The rest of the site still works. Try again, or go back to the home page.</p>
                <details style={{ margin: "1rem 0" }}>
                    <summary>Details</summary>
                    <pre style={{ whiteSpace: "pre-wrap" }}>{this.state.error.message}</pre>
                </details>
                <button type="button" onClick={this.reset}>Try again</button>{" "}
                <a href="/">Home</a>
            </div>
        );
    }
}

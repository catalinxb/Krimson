import { Component } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error("ErrorBoundary caught:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-background text-foreground flex items-center justify-center p-6">
          <div className="panel max-w-lg w-full p-8">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-primary-soft text-primary mb-5">
              <AlertTriangle className="h-5 w-5" />
            </span>
            <h2 className="text-xl font-semibold">Something went wrong</h2>
            <p className="mt-1 text-sm text-muted-foreground">An unexpected error occurred. Reloading usually fixes it.</p>
            <pre className="mt-5 max-h-40 overflow-auto rounded-lg bg-muted p-3 text-xs text-muted-foreground whitespace-pre-wrap">
              {this.state.error?.toString()}
            </pre>
            <button className="btn btn-primary mt-6" onClick={() => window.location.reload()}>
              <RotateCcw /> Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

import { Component, type ComponentType, type ReactNode } from "react";

// Stands in for `next/error` in the phone app.

export interface ErrorInfo {
  error: Error;
  retry: () => void;
  reset: () => void;
}

/** A component that shows `fallback` when what is inside it breaks. */
export function catchError<P extends object>(fallback: (props: P, info: ErrorInfo) => ReactNode): ComponentType<P & { children?: ReactNode }> {
  return class extends Component<P & { children?: ReactNode }, { error: Error | null }> {
    state = { error: null };
    static getDerivedStateFromError = (error: Error) => ({ error });
    again = () => this.setState({ error: null });
    render() {
      const { error } = this.state;
      return error ? fallback(this.props, { error, retry: this.again, reset: this.again }) : this.props.children;
    }
  };
}

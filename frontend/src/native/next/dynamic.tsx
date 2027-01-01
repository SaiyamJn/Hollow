import { lazy, Suspense, type ComponentType } from "react";

// Stands in for `next/dynamic` in the phone app. The code is there already, but
// what comes this way can wait until the screen around it has been drawn.
export default function dynamic<P extends object>(load: () => Promise<{ default: ComponentType<P> }>) {
  const Part = lazy(() => new Promise((go) => setTimeout(go, 60)).then(load)) as unknown as ComponentType<P>;
  return (props: P) => (
    <Suspense>
      <Part {...props} />
    </Suspense>
  );
}

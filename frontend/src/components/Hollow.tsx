import { lazy, Suspense } from "react";
import clsx from "clsx";

// Decorative, so a failed download (offline, or a stale tab after a deploy) shows nothing.
const HollowScene = lazy(() =>
  import("../three/HollowScene").catch(() => ({ default: () => null }) as never)
);

/** The 3D Hollow mark, loaded after the page around it. `className` sets its size. */
export function Hollow({ pulse, className }: { pulse?: number; className: string }) {
  return (
    <div className={clsx("relative", className)}>
      <Suspense fallback={null}>
        <HollowScene pulse={pulse} />
      </Suspense>
    </div>
  );
}

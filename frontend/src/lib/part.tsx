import { lazy, Suspense, useState, type ComponentType, type ReactNode } from "react";

type Load<P> = () => Promise<{ default: ComponentType<P> }>;
const parts: (() => Promise<unknown>)[] = [];

/**
 * A piece of Hollow with its own code. It is fetched when first shown, or by
 * `loadParts` a moment after the start. Only for what is behind the sign-in.
 */
export function part<P extends object>(load: Load<P>, loading: ReactNode = null) {
  let Loaded: ComponentType<P> | undefined;
  const fetchIt = async () => ({ default: (Loaded = (await load()).default) });
  const Later = lazy(fetchIt) as unknown as ComponentType<P>;
  parts.push(fetchIt);

  function Part(props: P) {
    // React keeps a loading state on screen for 300 ms, so skip it when there is nothing to load.
    const [Shown] = useState(() => Loaded ?? Later);
    return (
      <Suspense fallback={loading}>
        <Shown {...props} />
      </Suspense>
    );
  }
  return Object.assign(Part, { load: fetchIt });
}

/** Fetch everything, so it opens at once and is there without a connection. Loading one part can bring up others. */
export async function loadParts() {
  for (let i = 0; i < parts.length; i++) await parts[i]().catch(() => undefined);
}

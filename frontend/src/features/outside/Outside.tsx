"use client";

import clsx from "clsx";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { Mark } from "@/components/ui/Mark";
import { useThreshold, WALK_MS } from "@/three/useThreshold";

const Threshold = dynamic(() => import("@/three/Threshold"), { ssr: false });

/** Everything before the sign-in, in front of the same scene. */
export function Outside({ children }: { children: ReactNode }) {
  const path = usePathname();
  const entering = useThreshold((s) => s.standing === "in");
  useEffect(() => {
    const atDoor = /^\/(login|register|admin\/login)$/.test(path);
    useThreshold.setState({ standing: atDoor ? "door" : "front", lit: !path.startsWith("/admin") });
  }, [path]);

  return (
    <div className="relative min-h-dvh overflow-x-clip">
      <Threshold />
      <div className={clsx("relative transition-opacity duration-300", entering && "opacity-0")}>{children}</div>
      <div
        aria-hidden
        className={clsx(
          "pointer-events-none fixed inset-0 z-50 bg-opening opacity-0 transition-opacity delay-200 duration-400 ease-in",
          entering && "opacity-100"
        )}
      />
    </div>
  );
}

/** Walks the camera into the opening. Resolves when it is time to leave the page. */
export async function walkIn() {
  useThreshold.setState({ standing: "in" });
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  await new Promise((done) => setTimeout(done, still ? 0 : WALK_MS));
}

export const Wordmark = ({ className }: { className?: string }) => (
  <Link href="/" className={clsx("flex items-center gap-2.5 rounded-[8px] text-[1.0625rem] font-medium tracking-[-0.02em]", className)}>
    <Mark size={24} /> Hollow
  </Link>
);

/** A form at the door: the block on one side, the form in its own opening on the other. */
export function Door({ title, sub, children, footer }: { title: string; sub: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col lg:grid lg:grid-cols-[1fr_minmax(30rem,46%)]">
      <header className="flex h-[27dvh] min-h-40 items-start px-5 pb-5 pt-[calc(var(--inset-top)+1.25rem)] sm:px-7 sm:pt-[calc(var(--inset-top)+1.75rem)]">
        <Wordmark />
      </header>
      <main className="flex flex-1 flex-col lg:p-2.5 lg:pl-0">
        <div className="flex flex-1 flex-col justify-start rounded-t-opening bg-opening px-6 pt-9 pb-10 shadow-carve sm:items-center lg:justify-center lg:rounded-opening">
          <div className="w-full animate-rise sm:max-w-sm">
            <h1 className="text-[1.875rem] leading-tight tracking-[-0.035em]">{title}</h1>
            <p className="mt-2 text-[0.9375rem] text-pretty text-ink-2">{sub}</p>
            <div className="mt-8">{children}</div>
            {footer && <p className="mt-7 text-sm text-ink-2">{footer}</p>}
          </div>
        </div>
      </main>
    </div>
  );
}

export const textLink = "font-medium text-ink underline decoration-line-strong underline-offset-4 transition-colors hover:decoration-accent";

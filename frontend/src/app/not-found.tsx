import type { Metadata } from "next";
import Link from "next/link";
import { buttonClass } from "@/components/ui/Button";
import { Mark } from "@/components/ui/Mark";

export const metadata: Metadata = { title: "Nothing here" };

export default function NotFound() {
  return (
    <main className="grid min-h-dvh p-1.5 sm:p-2.5">
      <div className="grid animate-fade place-content-center justify-items-center rounded-opening bg-opening px-6 text-center shadow-carve">
        <Mark size={72} lit={false} className="text-ink-3/40" />
        <h1 className="mt-9 text-[clamp(2rem,6vw,3.25rem)] leading-tight tracking-[-0.04em]">Nothing in here</h1>
        <p className="mt-3 max-w-[36ch] text-pretty text-ink-2">
          This address leads nowhere. What you are looking for may have moved.
        </p>
        <Link href="/" className={buttonClass("primary", "lg") + " mt-8"}>
          Go home
        </Link>
      </div>
    </main>
  );
}

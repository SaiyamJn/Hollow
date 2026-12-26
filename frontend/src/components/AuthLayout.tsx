import type { FormEvent, ReactNode } from "react";
import { BrandMark } from "./BrandMark";
import { Hollow } from "./Hollow";

/** Sign-in scaffold: the Hollow object on one side, a plain form on the other. */
export function AuthLayout({
  title,
  subtitle,
  onSubmit,
  children,
}: {
  title: string;
  subtitle: ReactNode;
  onSubmit: (e: FormEvent) => void;
  children: ReactNode;
}) {
  return (
    <div className="app-shell grid grid-rows-[minmax(9rem,32vh)_1fr] overflow-y-auto text-primary lg:grid-cols-[1fr_minmax(26rem,38%)] lg:grid-rows-1">
      <Hollow className="h-full" />
      <main className="flex justify-center px-6 pb-10 lg:items-center lg:border-l lg:border-border lg:px-12">
        <form onSubmit={onSubmit} className="stagger w-full max-w-sm space-y-3">
          <BrandMark size="md" wordmark className="mb-6" />
          <h1 className="page-title">{title}</h1>
          <p className="pb-4 text-sm text-secondary">{subtitle}</p>
          {children}
        </form>
      </main>
    </div>
  );
}

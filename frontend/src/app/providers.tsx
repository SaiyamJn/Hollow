"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { Questions } from "@/components/ui/ask";
import { queryClient } from "@/lib/query";
import { useTheme } from "@/lib/theme";

export function Providers({ children }: { children: React.ReactNode }) {
  const mode = useTheme((s) => s.mode);
  return (
    <QueryClientProvider client={queryClient}>
      {children}
      <Questions />
      <Toaster
        theme={mode}
        position="bottom-center"
        offset={{ bottom: "calc(var(--tabbar) + 16px)" }}
        mobileOffset={{ bottom: "calc(var(--tabbar) + 12px)" }}
        gap={8}
        toastOptions={{
          unstyled: true,
          classNames: {
            toast:
              "pointer-events-auto flex w-full items-center gap-3 rounded-card bg-raised px-4 py-3 text-sm text-ink shadow-raise sm:w-[356px]",
            content: "min-w-0 flex-1",
            title: "font-medium",
            description: "mt-0.5 truncate text-[0.8125rem] text-ink-2",
            actionButton:
              "-my-1 h-8 shrink-0 rounded-[9px] px-3 text-[0.8125rem] font-medium text-accent-ink hover:bg-well-strong",
            icon: "shrink-0 text-ink-3 [&>svg]:size-4.5",
            error: "[&_[data-icon]]:text-danger",
          },
        }}
      />
    </QueryClientProvider>
  );
}

"use client";

import clsx from "clsx";
import { useState, type ReactNode } from "react";
import { useTaskClasses } from "@/lib/useTasks";

export function useClassFilter() {
  const { classes } = useTaskClasses();
  const [picked, setPicked] = useState<string | null>(null);
  // A class that was renamed or deleted elsewhere no longer filters.
  const group = picked && classes.includes(picked) ? picked : null;
  return { classes, group, setGroup: setPicked };
}

/** Narrow a screen down to one class. */
export function ClassFilter({
  classes,
  group,
  setGroup,
  children,
}: ReturnType<typeof useClassFilter> & { children?: ReactNode }) {
  return (
    <div role="group" aria-label="Class" className="flex flex-wrap items-center gap-1">
      {classes.length > 0 && (
        <>
          <FilterChip active={!group} onClick={() => setGroup(null)}>
            All
          </FilterChip>
          {classes.map((c) => (
            <FilterChip key={c} active={group === c} onClick={() => setGroup(group === c ? null : c)}>
              {c}
            </FilterChip>
          ))}
        </>
      )}
      {children}
    </div>
  );
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={clsx(
        "h-8 rounded-[9px] px-3 text-[0.8125rem] font-medium transition-colors pointer-coarse:h-9",
        active ? "bg-well-strong text-ink" : "text-ink-2 hover:bg-well hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}

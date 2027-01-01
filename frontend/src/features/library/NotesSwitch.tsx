"use client";

import { Segmented } from "@/components/ui/Field";
import { go } from "@/lib/nav";

/** On phones, notebooks and quick notes share one tab. */
export function NotesSwitch({ value }: { value: "notebooks" | "quick-notes" }) {
  return (
    <div className="lg:hidden">
      <Segmented
        label="Kind of notes"
        value={value}
        onChange={(next) => go(`/${next}`, { replace: true })}
        options={[
          { value: "notebooks", label: "Notebooks" },
          { value: "quick-notes", label: "Quick notes" },
        ]}
      />
    </div>
  );
}

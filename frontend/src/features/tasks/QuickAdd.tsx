"use client";

import { CornerDownLeft, Maximize2, Plus } from "lucide-react";
import { useState } from "react";
import { IconButton } from "@/components/ui/Button";
import { fmt } from "@/lib/dates";
import { taskActions, useTaskClasses } from "@/lib/useTasks";
import { useUi } from "@/stores/ui";
import { DueField } from "./fields";

/** Type, Enter, next. The dialog is one button away when a task needs more. */
export function QuickAdd({ group, day }: { group: string | null; /** What is added here is due on this day. */ day?: Date }) {
  const [title, setTitle] = useState("");
  const [chosen, setChosen] = useState<Date | null>(null);
  const due = chosen ?? day ?? null;
  const { defaultClass } = useTaskClasses();
  const set = useUi((s) => s.set);
  const where = group ?? defaultClass;
  const draft = { title: title.trim(), group: group ?? undefined, dueAt: due?.toISOString() };
  const clear = () => {
    setTitle("");
    setChosen(null);
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!draft.title) return;
        clear();
        taskActions.add(draft);
      }}
      className="flex min-h-13 items-center gap-2 rounded-card bg-raised pr-2 pl-4 shadow-lift transition-shadow focus-within:ring-2 focus-within:ring-accent"
    >
      <Plus size={18} className="shrink-0 text-ink-3" />
      <input
        aria-label="New task"
        placeholder={day ? `Add to ${fmt.weekdayLong(day)}` : where ? `Add to ${where}` : "What needs doing?"}
        maxLength={300}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        className="h-12 min-w-0 flex-1 bg-transparent px-1 text-base outline-none"
      />
      {title.trim() && (
        <div className="flex animate-fade items-center gap-1">
          <DueField value={due} onChange={setChosen} />
          <IconButton
            label="More options"
            onClick={() => {
              set({ taskDialog: { draft } });
              clear();
            }}
            className="max-sm:hidden"
          >
            <Maximize2 />
          </IconButton>
          <IconButton label="Add task" type="submit" className="bg-ink! text-opening! hover:bg-ink/85!">
            <CornerDownLeft />
          </IconButton>
        </div>
      )}
    </form>
  );
}

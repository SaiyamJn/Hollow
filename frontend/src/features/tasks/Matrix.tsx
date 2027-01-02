"use client";

import clsx from "clsx";
import { compareTaskPriority, FOCUS } from "@/lib/focus";
import type { Task } from "@/lib/types";
import { useTaskClasses } from "@/lib/useTasks";
import { Card, CardFace } from "./Board";
import { CellList, Cells, useTaskKeys, type Cell } from "./cells";
import { FocusDot } from "./fields";
import type { View } from "./views";

/** Open tasks as a 2×2 of important and urgent. Dragging one changes its focus. */
export function Matrix({ tasks, view }: { tasks: Task[]; view: View }) {
  const setup = useTaskClasses();
  const open = tasks.filter((t) => !t.done).sort(compareTaskPriority);
  const boxes = [...FOCUS, { id: "none" as const, label: "Unsorted", hint: "No focus yet" }].map((f) => ({
    ...f,
    cell: { id: f.id, name: f.label, patch: { focus: f.id }, tasks: open.filter((t) => t.focus === f.id) } satisfies Cell,
  }));
  const cells = boxes.map((b) => b.cell);
  useTaskKeys(cells);
  return (
    <Cells cells={cells} face={(t) => <CardFace task={t} view={view} setup={setup} lifted />}>
      <div className="grid gap-3 md:grid-cols-2">
        {[boxes.slice(0, 2), boxes.slice(2, 4), boxes.slice(4)].map((row, i) => (
          <div key={i} data-row className="contents">
            {row.map(({ id, label, hint, cell }) => (
              <section
                key={id}
                aria-label={label}
                className={clsx(
                  "flex flex-col rounded-[18px] bg-well p-2 ring-1 ring-line ring-inset",
                  id === "none" ? "md:col-span-2" : "md:min-h-56",
                )}
              >
                <header className="flex items-center gap-2 px-2 pt-1.5 pb-2.5">
                  <FocusDot focus={id} size={10} />
                  <h2 className="text-sm font-semibold">{label}</h2>
                  <span className="truncate text-xs text-ink-3">{hint}</span>
                  <span className="ml-auto text-xs tabular text-ink-3">{cell.tasks.length || ""}</span>
                </header>
                <CellList cell={cell} className="flex-1 rounded-[12px]">
                  {(t) => <Card task={t} view={view} setup={setup} />}
                </CellList>
                {!cell.tasks.length && (
                  <p className="pointer-events-none m-auto px-4 py-6 text-center text-[0.8125rem] text-ink-3">Drag a task here</p>
                )}
              </section>
            ))}
          </div>
        ))}
      </div>
    </Cells>
  );
}

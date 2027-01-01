"use client";

import { Pencil, Plus, Star, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { askText, confirm } from "@/components/ui/ask";
import { Button, IconButton } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { inputClass } from "@/components/ui/Field";
import { Grip, Sortable } from "@/components/ui/Sortable";
import { deleteTaskClass, errorText, renameTaskClass, saveTaskClasses } from "@/lib/api";
import { keys, queryClient } from "@/lib/query";
import type { TaskClasses } from "@/lib/types";
import { useTaskClasses } from "@/lib/useTasks";

const refresh = () =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: keys.classes }),
    queryClient.invalidateQueries({ queryKey: keys.tasks }),
  ]);

/** Name, order and default of the classes tasks can be in. */
export function ClassesDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { classes, defaultClass } = useTaskClasses();
  const [name, setName] = useState("");

  async function save(next: string[], fallback = defaultClass) {
    try {
      queryClient.setQueryData<TaskClasses>(keys.classes, await saveTaskClasses(next, fallback));
    } catch (err) {
      toast.error(errorText(err));
      throw err;
    }
  }

  function add() {
    const wanted = name.trim();
    if (!wanted) return;
    if (classes.some((c) => c.toLowerCase() === wanted.toLowerCase())) return void toast(`There is already a class “${wanted}”.`);
    void save([...classes, wanted]).then(() => setName("")).catch(() => undefined);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Classes"
      description="Group tasks by area. New tasks go to the starred one unless you pick another."
    >
      <Sortable
        label="Classes"
        name={(c) => c.id}
        className="-mx-2"
        items={classes.map((c) => ({ id: c }))}
        onReorder={save}
      >
        {({ id }) => (
          <div className="group/item flex h-11 items-center gap-1 rounded-control px-1 hover:bg-well">
            <Grip label={id} />
            <span className="min-w-0 flex-1 truncate text-sm">{id}</span>
            <IconButton
              label={id === defaultClass ? "Stop using as default" : "Use as default"}
              size="sm"
              active={id === defaultClass}
              onClick={() => void save(classes, id === defaultClass ? "" : id).catch(() => undefined)}
              className={id === defaultClass ? "text-accent-ink!" : undefined}
            >
              <Star fill={id === defaultClass ? "currentColor" : "none"} />
            </IconButton>
            <IconButton
              label={`Rename ${id}`}
              size="sm"
              onClick={() =>
                void askText({
                  title: "Rename class",
                  label: "Name",
                  initial: id,
                  action: "Save",
                  submit: (value) => (value === id ? Promise.resolve() : renameTaskClass(id, value)),
                }).then(refresh)
              }
            >
              <Pencil />
            </IconButton>
            <IconButton
              label={`Delete ${id}`}
              size="sm"
              onClick={async () => {
                const ok = await confirm({
                  title: `Delete the class “${id}”?`,
                  description: "Its tasks stay. They just won't have a class.",
                  action: "Delete class",
                  danger: true,
                });
                if (!ok) return;
                await deleteTaskClass(id).catch((err) => toast.error(errorText(err)));
                void refresh();
              }}
            >
              <Trash2 />
            </IconButton>
          </div>
        )}
      </Sortable>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input
          aria-label="New class"
          placeholder="New class"
          maxLength={50}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputClass}
        />
        <Button type="submit" icon={<Plus size={15} />} disabled={!name.trim()} className="h-10 pointer-coarse:h-12">
          Add
        </Button>
      </form>
    </Dialog>
  );
}

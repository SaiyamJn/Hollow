import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { deleteTaskClass, fetchTaskClasses, renameTaskClass, updateTaskClassesOrder } from "../lib/api";
import type { Task } from "../lib/types";
import { useTaskMutations } from "../lib/useTaskMutations";
import { GroupFilterBar, ManageClassesDialog } from "./GroupSelector";

const ALL = "All";

/** Class filter for a task list: the filtered tasks plus the bar that controls it. */
export function useTaskClasses(tasks: Task[] | undefined) {
  const { invalidate } = useTaskMutations();
  const { data } = useQuery({ queryKey: ["task-classes"], queryFn: fetchTaskClasses });
  const [selected, setSelected] = useState(ALL);
  const [manageOpen, setManageOpen] = useState(false);
  const defaultClass = data?.defaultClass || "";

  // Configured order first, then any class that only exists on a task.
  const classes = useMemo(() => {
    const used = (tasks ?? []).map((t) => t.group?.trim()).filter((g): g is string => !!g);
    return [...new Set([...(data?.classes ?? []), ...used])];
  }, [data, tasks]);

  useEffect(() => {
    if (selected !== ALL && !classes.includes(selected)) setSelected(ALL);
  }, [classes, selected]);

  const filtered = useMemo(() => {
    if (selected === ALL) return tasks ?? [];
    const target = selected.toLowerCase();
    return (tasks ?? []).filter((t) => (t.group ?? "").trim().toLowerCase() === target);
  }, [tasks, selected]);

  const filterBar = (
    <>
      <GroupFilterBar
        groups={classes}
        selected={selected}
        onSelect={setSelected}
        onManage={() => setManageOpen(true)}
        defaultGroup={defaultClass}
      />
      <ManageClassesDialog
        open={manageOpen}
        onOpenChange={setManageOpen}
        classes={classes}
        defaultClass={defaultClass}
        onSaveOrder={async (order, nextDefault) => {
          await updateTaskClassesOrder(order, nextDefault);
          invalidate();
        }}
        onRenameClass={async (from, to) => {
          await renameTaskClass(from, to);
          invalidate();
          if (selected === from) setSelected(to);
        }}
        onDeleteClass={async (name) => {
          await deleteTaskClass(name);
          invalidate();
        }}
      />
    </>
  );

  return {
    classes,
    defaultClass,
    filtered,
    filterBar,
    /** The selected class, or null while showing all. */
    selected: selected === ALL ? null : selected,
  };
}

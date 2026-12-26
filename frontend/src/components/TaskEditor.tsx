import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { createTask, updateTask } from "../lib/api";
import { requestReminderPermissionIfNeeded } from "../lib/notify";
import { reconcileTaskMutation } from "../lib/taskCache";
import { normalizeFocus, type TaskFocus } from "../lib/taskFocus";
import type { Task } from "../lib/types";
import { useTaskMutations } from "../lib/useTaskMutations";
import { ConfirmDialog } from "./ConfirmDialog";
import { DateTimePicker } from "./DateTimePicker";
import { FocusField } from "./FocusField";
import { GroupSelector } from "./GroupSelector";
import { RepeatField, repeatPayload, type RepeatDraft } from "./RepeatPanel";
import { Button } from "./ui/button";
import { Dialog, DialogContent } from "./ui/dialog";
import { Input } from "./ui/input";

type Draft = RepeatDraft & {
  /** Set when editing an existing task. */
  id?: string;
  title: string;
  description: string;
  group: string;
  due: Date | null;
  focus: TaskFocus;
};

const NO_REPEAT: RepeatDraft = {
  repeat: null,
  repeatDays: null,
  repeatInterval: 1,
  repeatEnd: null,
  repeatUntil: null,
  repeatCount: null,
};

/** State and dialog for creating or editing a task. Render `dialog` once in the page. */
export function useTaskEditor({
  groups,
  defaultGroup,
  onCreated,
}: {
  groups: string[];
  defaultGroup: string;
  onCreated?: () => void;
}) {
  const queryClient = useQueryClient();
  const { remove, invalidate } = useTaskMutations();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const save = useMutation({
    mutationFn: async (d: Draft) => {
      const task = {
        title: d.title.trim(),
        description: d.description.trim(),
        group: d.group.trim(),
        dueAt: d.due?.toISOString() ?? null,
        focus: d.focus,
        ...repeatPayload(d),
      };
      if (d.id) {
        const saved = await updateTask(d.id, task);
        queryClient.setQueryData<Task[]>(["tasks"], (old) => reconcileTaskMutation(old, saved));
      } else {
        await createTask({ ...task, description: task.description || undefined, dueAt: task.dueAt ?? undefined });
        onCreated?.();
      }
    },
    onSuccess: () => {
      invalidate();
      setDraft(null);
    },
  });

  function open(next: Draft) {
    save.reset();
    setDraft(next);
  }

  function submit() {
    if (!draft?.title.trim() || save.isPending) return;
    if (draft.due) requestReminderPermissionIfNeeded();
    save.mutate(draft);
  }

  const error = save.error && ((save.error as any).response?.data?.error ?? "Couldn't save this task.");

  const dialog = (
    <>
      <Dialog open={draft !== null} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent title={draft?.id ? "Edit task" : "New task"} className="max-w-md">
          {draft && (
            <div className="space-y-3">
              <Input
                autoFocus={!draft.id}
                placeholder="What's the plan?"
                aria-label="Title"
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                onKeyDown={(e) => e.key === "Enter" && submit()}
              />
              <textarea
                className="field min-h-[72px] max-h-[40vh] resize-none overflow-y-auto"
                placeholder="A little context, if you like"
                aria-label="Description"
                value={draft.description}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
              />
              <GroupSelector
                value={draft.group}
                onChange={(group) => setDraft({ ...draft, group })}
                availableGroups={groups}
                defaultGroup={defaultGroup}
              />
              <DateTimePicker
                value={draft.due}
                onChange={(due) => setDraft({ ...draft, due, ...(due ? {} : NO_REPEAT) })}
              />
              <RepeatField
                due={draft.due}
                value={draft}
                onChange={(next) => setDraft({ ...draft, ...next })}
                disabled={!draft.due}
              />
              <FocusField value={draft.focus} onChange={(focus) => setDraft({ ...draft, focus })} />
              {error && <p className="text-sm text-danger">{error}</p>}
              <div className="flex items-center gap-2 pt-2">
                {draft.id && (
                  <button
                    type="button"
                    title="Delete task"
                    aria-label="Delete task"
                    className="mr-auto rounded-lg p-2 text-secondary hover:text-danger"
                    onClick={() => setConfirmDelete(true)}
                  >
                    <Trash2 size={16} />
                  </button>
                )}
                <Button className={draft.id ? "" : "flex-1"} variant="ghost" onClick={() => setDraft(null)}>
                  Cancel
                </Button>
                <Button
                  className={draft.id ? "min-w-28" : "flex-1"}
                  variant="accent"
                  disabled={!draft.title.trim() || save.isPending}
                  onClick={submit}
                >
                  {save.isPending ? "Saving…" : draft.id ? "Save" : "Add task"}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Move to recycle bin?"
        message={`Move “${draft?.title ?? ""}” to the recycle bin? You can restore it within 7 days.`}
        confirmLabel="Move"
        onConfirm={() => {
          if (draft?.id) remove.mutate(draft.id);
          setConfirmDelete(false);
          setDraft(null);
        }}
      />
    </>
  );

  return {
    dialog,
    create: (initial: { title?: string; group: string; due?: Date }) =>
      open({ title: "", description: "", focus: "none", ...NO_REPEAT, ...initial, due: initial.due ?? null }),
    edit: (task: Task, id = task.id) =>
      open({
        id,
        title: task.title,
        description: task.description ?? "",
        group: task.group ?? "",
        due: task.dueAt ? new Date(task.dueAt) : null,
        focus: normalizeFocus(task.focus),
        repeat: task.repeatRule ?? null,
        repeatDays: task.repeatDays ?? null,
        repeatInterval: task.repeatInterval ?? 1,
        repeatEnd: task.repeatEnd ?? null,
        repeatUntil: task.repeatUntil ? new Date(task.repeatUntil) : null,
        repeatCount: task.repeatCount ?? null,
      }),
  };
}

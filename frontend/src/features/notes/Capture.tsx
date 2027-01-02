"use client";

import { ArrowUp } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Segmented } from "@/components/ui/Field";
import { go } from "@/lib/nav";
import { blankNote, editNote } from "@/lib/notes";
import { taskActions } from "@/lib/useTasks";
import { uuid } from "@/lib/uuid";

/** One line to get something out of your head, as a note or a task. */
export function Capture({ onCaptured, className }: { onCaptured?: () => void; className?: string }) {
  const [text, setText] = useState("");
  const [kind, setKind] = useState<"note" | "task">("note");

  function submit(e: FormEvent) {
    e.preventDefault();
    const value = text.trim();
    if (!value) return;
    setText("");
    if (kind === "task") {
      taskActions.add({ title: value.replace(/\s*\n\s*/g, " ") });
      onCaptured?.();
      return;
    }
    const id = uuid();
    editNote(blankNote(id, "note"), { content: value });
    onCaptured?.();
    toast("Saved to quick notes", { action: { label: "Open", onClick: () => go(`/quick-notes?note=${id}`) } });
  }

  return (
    <form
      onSubmit={submit}
      className={`max-w-xl rounded-[18px] bg-raised p-2 shadow-lift transition-shadow focus-within:ring-2 focus-within:ring-accent ${className ?? ""}`}
    >
      <textarea
        rows={1}
        aria-label={kind === "note" ? "Quick note" : "New task"}
        placeholder={kind === "note" ? "What’s on your mind?" : "What needs doing?"}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) submit(e);
        }}
        className="field-sizing-content block max-h-40 min-h-11 w-full resize-none bg-transparent px-2.5 pt-2.5 pb-1 text-base outline-none"
      />
      <div className="flex items-center justify-between">
        <Segmented
          label="Save as"
          value={kind}
          onChange={setKind}
          options={[
            { value: "note", label: "Note" },
            { value: "task", label: "Task" },
          ]}
        />
        <button
          type="submit"
          aria-label={kind === "note" ? "Save note" : "Add task"}
          disabled={!text.trim()}
          className="grid size-9 place-items-center rounded-control bg-accent text-on-accent transition-[background-color,opacity] hover:bg-accent/85 disabled:opacity-25 pointer-coarse:size-10"
        >
          <ArrowUp size={17} />
        </button>
      </div>
    </form>
  );
}

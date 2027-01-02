"use client";

import clsx from "clsx";
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Columns3,
  Ellipsis,
  Grid2x2,
  List,
  Pencil,
  Plus,
  Rows3,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { askText, confirm } from "@/components/ui/ask";
import { Button, IconButton } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Field";
import { Menu, type MenuEntry } from "@/components/ui/Menu";
import { Empty, Failed, Rows } from "@/components/ui/States";
import { Heading, Screen } from "@/features/shell/Screen";
import { addDays, startOfDay, startOfWeek } from "@/lib/dates";
import { compareTaskPriority, FOCUS } from "@/lib/focus";
import { useMedia } from "@/lib/hooks";
import { isBusy, isTyping } from "@/lib/keybinds";
import { classColor, listActions } from "@/lib/taskSetup";
import { flatten } from "@/lib/taskCache";
import type { Named, Task, TaskClasses } from "@/lib/types";
import { useTasks } from "@/lib/useTasks";
import { useUi } from "@/stores/ui";
import { Board } from "./Board";
import { CellList, Cells, useTaskKeys, type Cell } from "./cells";
import { ClassesDialog } from "./ClassesDialog";
import { FocusDot, labelsOf, newSection } from "./fields";
import { classMenu, labelMenu } from "./listMenus";
import { Matrix } from "./Matrix";
import { QuickAdd } from "./QuickAdd";
import { TaskDetails } from "./TaskDetails";
import { TaskChips } from "./TaskRail";
import { TaskRow } from "./TaskRow";
import { Dot, isForToday, useTaskViews, type View } from "./views";

/** The next round of a repeating task stays out of the way until its day. */
const isWaiting = (t: Task, tomorrow: Date) => !t.done && !!t.repeatRule && !!t.dueAt && new Date(t.dueAt) >= tomorrow;

/** A cell with what the list needs to show its heading. */
interface Group extends Cell {
  mark?: React.ReactNode;
  section?: Named;
  folded?: boolean;
}

const byOrder = (a: Task, b: Task) => b.order - a.order;
const byDue = (a: Task, b: Task) => a.dueAt!.localeCompare(b.dueAt!);

function byDate(tasks: Task[], now: Date, starredFirst: boolean): Group[] {
  const today = startOfDay(now);
  const tomorrow = addDays(today, 1);
  const nextWeek = addDays(startOfWeek(today), 7);
  const groups: Record<string, Task[]> = { Starred: [], Overdue: [], Today: [], "This week": [], Upcoming: [], "No date": [] };
  for (const t of tasks) {
    const due = t.dueAt ? new Date(t.dueAt) : null;
    const name =
      starredFirst && t.starred
        ? "Starred"
        : !due
          ? "No date"
          : due < today
            ? "Overdue"
            : due < tomorrow
              ? "Today"
              : due < nextWeek
                ? "This week"
                : "Upcoming";
    groups[name].push(t);
  }
  return Object.entries(groups)
    .filter(([, list]) => list.length)
    .map(([name, list]) => ({
      id: name,
      name,
      tasks: list.sort(["This week", "Upcoming"].includes(name) ? byDue : compareTaskPriority),
    }));
}

function groupOpen(open: Task[], view: View, by: string, setup: TaskClasses, now: Date): Group[] {
  const sections = view.kind === "class" ? (setup.lists[view.name]?.sections ?? []) : [];
  const mode = by === "class" && view.kind === "class" ? "auto" : by;
  if (mode === "auto" && view.kind === "class") {
    const known = new Set(sections.map((s) => s.id));
    return [
      {
        id: "",
        name: sections.length ? "No section" : "",
        patch: { section: "" },
        sorted: true,
        tasks: open.filter((t) => !known.has(t.section)).sort(byOrder),
      },
      ...sections.map((s) => ({
        id: s.id,
        name: s.name,
        section: s,
        patch: { section: s.id },
        sorted: true,
        tasks: open.filter((t) => t.section === s.id).sort(byOrder),
      })),
    ].filter((g) => "section" in g || g.tasks.length || !sections.length);
  }
  if (mode === "class") {
    return [...setup.classes, ""]
      .map((name) => ({
        id: name || "-",
        name: name || "No class",
        mark: <Dot color={name ? classColor(setup, name) : undefined} />,
        patch: { group: name },
        sorted: true,
        tasks: open.filter((t) => t.group === name).sort(byOrder),
      }))
      .filter((g) => g.tasks.length);
  }
  if (mode === "focus") {
    return [...FOCUS, { id: "none" as const, label: "No focus" }].map((f) => ({
      id: f.id,
      name: f.label,
      mark: <FocusDot focus={f.id} size={10} />,
      patch: { focus: f.id },
      sorted: true,
      tasks: open.filter((t) => t.focus === f.id).sort(byOrder),
    }));
  }
  if (mode === "none") return [{ id: "all", name: "", patch: {}, sorted: true, tasks: [...open].sort(byOrder) }];
  if (mode === "auto" && (view.id === "my-day" || view.id === "important")) {
    return [{ id: "all", name: "", tasks: [...open].sort(compareTaskPriority) }];
  }
  return byDate(open, now, view.id !== "important" && view.id !== "planned");
}

export default function Tasks() {
  const { now, tasks, setup, view } = useTaskViews();
  const { error, refetch } = useTasks();
  const { taskLayout, taskGroups, taskLanes, taskDialog, set } = useUi();
  const roomy = useMedia("(min-width: 64rem)");
  const [managing, setManaging] = useState(false);
  const [text, setText] = useState("");
  const looking = text.trim().toLowerCase();

  // Nothing is left to sort into columns once it is done.
  const layout = view.id === "completed" ? "list" : taskLayout;
  const tomorrow = addDays(startOfDay(now), 1);
  const shown = (tasks ?? []).filter(
    (t) =>
      view.has(t) &&
      (!looking ||
        [
          t.title,
          t.description,
          t.group,
          ...labelsOf(t.labels, setup).map((l) => l.name),
          ...(t.subtasks ?? []).map((s) => s.title),
        ].some((s) => s.toLowerCase().includes(looking))),
  );
  const ready = shown.filter((t) => !isWaiting(t, tomorrow));
  const openCount = ready.filter((t) => !t.done).length;

  const open = taskDialog && "task" in taskDialog ? taskDialog.task : null;
  const beside = roomy && open && (flatten(tasks).find((t) => t.id === open.id) ?? null);
  useEffect(() => {
    // A panel left open would come back as a dialog on the next screen.
    return () => {
      const { taskDialog: left, set } = useUi.getState();
      if (left && "task" in left) set({ taskDialog: null });
    };
  }, []);
  const aside = useRef<HTMLElement>(null);
  const close = () => {
    set({ taskDialog: null });
    if (open) document.querySelector<HTMLElement>(`#content [data-task="${CSS.escape(open.id)}"]`)?.focus();
  };
  const closing = useRef(close);
  useEffect(() => {
    closing.current = close;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.key !== "Escape" || isBusy()) return;
      const { taskDialog } = useUi.getState();
      if (!taskDialog || !("task" in taskDialog)) return;
      e.preventDefault();
      closing.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  // Opened from the list, the keyboard goes along.
  useEffect(() => {
    if (open && roomy) aside.current?.focus({ preventScroll: true });
  }, [open, roomy]);

  const label = view.kind === "label" && setup.labels.find((l) => `label:${l.id}` === view.id);
  const options: MenuEntry[] = [
    ...(layout === "board"
      ? [
          {
            label: "Rows",
            icon: <Rows3 />,
            items: (
              [
                ["none", "None"],
                ...(view.kind === "class" ? [["section", "By section"]] : [["class", "By class"]]),
                ["focus", "By focus"],
              ] as ["none" | "class" | "section" | "focus", string][]
            ).map(([value, name]) => ({ label: name, checked: taskLanes === value, onSelect: () => set({ taskLanes: value }) })),
          },
        ]
      : layout === "list" && view.id !== "completed"
        ? [
            {
              label: "Group by",
              icon: <Rows3 />,
              items: (
                [
                  ["auto", view.kind === "class" ? "Section" : "Automatic"],
                  ["date", "Date"],
                  ...(view.kind === "class" ? [] : [["class", "Class"]]),
                  ["focus", "Focus"],
                  ["none", "My order"],
                ] as [typeof taskGroups, string][]
              ).map(([value, name]) => ({
                label: name,
                checked: taskGroups === value,
                onSelect: () => set({ taskGroups: value }),
              })),
            },
          ]
        : []),
    view.kind === "class" && { label: "New section…", icon: <Plus />, onSelect: () => void newSection(view.name) },
    { label: "Arrange classes…", icon: <SlidersHorizontal />, onSelect: () => setManaging(true) },
    (view.kind === "class" || label) && "line",
    ...(view.kind === "class" ? classMenu(view.name, setup) : label ? labelMenu(label) : []),
  ];

  return (
    <div className="flex h-full">
      <div className="relative min-w-0 flex-1">
        <Screen
          title={view.id ? view.name : "Tasks"}
          quiet
          width={layout === "list" ? "narrow" : layout === "matrix" ? "wide" : "full"}
          actions={
            <>
              {view.id !== "completed" && (
                <Segmented
                  label="Layout"
                  value={layout}
                  onChange={(taskLayout) => set({ taskLayout })}
                  className="mr-1 [&>button]:px-3"
                  options={[
                    { value: "list", label: <List size={16} />, title: "List" },
                    { value: "board", label: <Columns3 size={16} />, title: "Board" },
                    { value: "matrix", label: <Grid2x2 size={16} />, title: "Matrix" },
                  ]}
                />
              )}
              <Menu
                label="View options"
                items={options}
                trigger={
                  <IconButton label="View options">
                    <Ellipsis />
                  </IconButton>
                }
              />
            </>
          }
        >
          <Heading
            sub={
              view.sub ??
              (tasks && (view.id === "completed" ? `${shown.length} done` : openCount ? `${openCount} open` : "Nothing open"))
            }
            aside={<Look value={text} onChange={setText} />}
          >
            <span className="flex items-center gap-3">
              {view.kind !== "smart" && <span className="flex [&>*]:size-4 [&>svg]:size-6">{view.icon}</span>}
              {view.id ? view.name : "Tasks"}
            </span>
          </Heading>
          <div className="mb-4 lg:hidden">
            <TaskChips />
          </div>
          {view.id !== "completed" && (
            <div className={clsx("mb-7", layout === "board" && "max-w-2xl")}>
              <QuickAdd group={null} preset={view.preset} />
            </div>
          )}

          {!tasks ? (
            error ? (
              <Failed error={error} what="your tasks" retry={() => void refetch()} />
            ) : (
              <Rows count={6} />
            )
          ) : looking && !shown.length ? (
            <Empty title="Nothing found">
              No task in {view.name} mentions “{text.trim()}”.
            </Empty>
          ) : layout === "board" ? (
            <Board tasks={ready} view={view} />
          ) : layout === "matrix" ? (
            <Matrix tasks={ready} view={view} />
          ) : (
            <TaskList key={view.id} tasks={shown} all={tasks} view={view} setup={setup} now={now} by={taskGroups} />
          )}
        </Screen>
      </div>
      {beside && (
        <aside
          ref={aside}
          tabIndex={-1}
          aria-label="Task details"
          className="relative z-30 w-[23.5rem] shrink-0 animate-[slide_260ms_var(--ease)_both] overflow-y-auto border-l border-line bg-raised px-5 pt-5 pb-5 outline-none"
        >
          <TaskDetails key={beside.id} task={beside} close={close} />
        </aside>
      )}
      <ClassesDialog open={managing} onOpenChange={setManaging} />
    </div>
  );
}

/** Narrows down what is on the screen. */
function Look({ value, onChange }: { value: string; onChange: (text: string) => void }) {
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || isBusy()) return;
      e.preventDefault();
      field.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  return (
    <label className="flex h-9 w-44 items-center gap-2 rounded-full bg-well px-3.5 text-[0.8125rem] text-ink-3 ring-1 ring-line ring-inset focus-within:ring-2 focus-within:ring-accent">
      <Search size={14} className="shrink-0" />
      <input
        ref={field}
        aria-label="Look through these tasks"
        placeholder="Filter"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          e.preventDefault();
          onChange("");
          e.currentTarget.blur();
        }}
        className="min-w-0 flex-1 bg-transparent text-ink outline-none"
      />
      {value && (
        <button type="button" aria-label="Clear" onClick={() => onChange("")} className="hover:text-ink">
          <X size={14} />
        </button>
      )}
    </label>
  );
}

function TaskList({
  tasks,
  all,
  view,
  setup,
  now,
  by,
}: {
  tasks: Task[];
  all: Task[];
  view: View;
  setup: TaskClasses;
  now: Date;
  by: string;
}) {
  const tomorrow = addDays(startOfDay(now), 1);
  const ready = tasks.filter((t) => !t.done && !isWaiting(t, tomorrow));
  const waiting = tasks.filter((t) => isWaiting(t, tomorrow));
  const done = tasks
    .filter((t) => t.done)
    .sort((a, b) => (b.completedAt ?? b.createdAt).localeCompare(a.completedAt ?? a.createdAt));
  const groups = view.id === "completed" ? [] : groupOpen(ready, view, by, setup, now);
  // What might belong in today, without putting it there.
  const ideas =
    view.id === "my-day"
      ? all
          .filter((t) => !t.done && !isForToday(t, now) && (t.starred || (t.dueAt && new Date(t.dueAt) < addDays(tomorrow, 2))))
          .sort(compareTaskPriority)
          .slice(0, 6)
      : [];
  const extra: Group[] = [
    ...(ideas.length ? [{ id: "ideas", name: "Suggestions", tasks: ideas, folded: ready.length > 0 }] : []),
    ...(waiting.length ? [{ id: "waiting", name: "Comes back later", tasks: waiting, folded: true }] : []),
    ...(done.length ? [{ id: "done", name: "Completed", tasks: done, folded: view.id !== "completed" }] : []),
  ];
  const cells = [...groups, ...extra];
  useTaskKeys(cells);

  const inClass = view.kind === "class";
  const sections = inClass ? (setup.lists[view.name]?.sections ?? []) : [];
  return (
    <Cells
      cells={cells}
      face={(t) => (
        <div className="rounded-[14px] bg-raised px-3 shadow-raise">
          <TaskRow task={t} compact />
        </div>
      )}
    >
      <div className="space-y-7">
        {!ready.length && !sections.length && view.id !== "completed" && (
          <Empty title={done.length ? "All done" : view.id === "my-day" ? "A clear day" : "A clear list"}>
            {done.length ? "Everything here is finished. Add what comes next above." : view.empty}
          </Empty>
        )}
        {view.id === "completed" && !done.length && <Empty title="Nothing finished yet">{view.empty}</Empty>}
        {cells.map((g) => (
          <GroupView key={g.id} group={g} view={view} sections={sections} />
        ))}
        {inClass && (by === "auto" || by === "class") && (
          <Button
            size="sm"
            variant="ghost"
            icon={<Plus size={14} />}
            onClick={() => void newSection(view.name)}
            className="-ml-3"
          >
            New section
          </Button>
        )}
      </div>
    </Cells>
  );
}

/** Long lists of finished tasks open a bit at a time. */
const STEP = 40;

function GroupView({ group, view, sections }: { group: Group; view: View; sections: Named[] }) {
  const { name, tasks, section, mark } = group;
  const [open, setOpen] = useState(!group.folded);
  const [limit, setLimit] = useState(STEP);
  const [adding, setAdding] = useState(false);
  if (!name && !tasks.length) return null;
  const at = section ? sections.indexOf(section) : 0;
  const list = view.name;
  const menu: MenuEntry[] = section
    ? [
        {
          label: "Rename…",
          icon: <Pencil />,
          onSelect: () =>
            void askText({ title: "Rename section", label: "Name", initial: name, action: "Save" }).then(
              (next) => next && listActions.renameSection(list, section.id, next.slice(0, 50)),
            ),
        },
        at > 0 && { label: "Move up", icon: <ArrowUp />, onSelect: () => listActions.moveSection(list, section.id, -1) },
        at < sections.length - 1 && {
          label: "Move down",
          icon: <ArrowDown />,
          onSelect: () => listActions.moveSection(list, section.id, 1),
        },
        "line",
        {
          label: "Delete",
          icon: <Trash2 />,
          danger: true,
          onSelect: () =>
            void (
              tasks.length
                ? confirm({
                    title: `Delete the section “${name}”?`,
                    description: `Its tasks stay in ${list}.`,
                    action: "Delete",
                    danger: true,
                  })
                : Promise.resolve(true)
            ).then((yes) => yes && listActions.removeSection(list, section.id)),
        },
      ]
    : [];
  return (
    <section>
      {name && (
        <div className="mb-1 flex h-9 items-center gap-1 border-b border-line">
          <h2 className="min-w-0 flex-1">
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpen(!open)}
              className={clsx(
                "flex h-9 w-full items-center gap-2.5 text-[0.8125rem] font-medium tracking-normal",
                name === "Overdue" && !section ? "text-danger" : "text-ink-2 hover:text-ink",
              )}
            >
              {mark}
              <span className="truncate">{name}</span>
              <span className="tabular opacity-70">{tasks.length}</span>
              <ChevronRight
                size={14}
                className={clsx("ml-auto opacity-70 transition-transform duration-200", open && "rotate-90")}
              />
            </button>
          </h2>
          {section && (
            <>
              <IconButton
                label={`Add a task to ${name}`}
                size="sm"
                onClick={() => {
                  setOpen(true);
                  setAdding(true);
                }}
              >
                <Plus />
              </IconButton>
              <Menu
                label={`Section ${name}`}
                items={menu}
                trigger={
                  <IconButton label={`Section ${name}`} size="sm">
                    <Ellipsis />
                  </IconButton>
                }
              />
            </>
          )}
        </div>
      )}
      {open && (
        <CellList
          cell={group}
          tasks={tasks.slice(0, limit)}
          gap=""
          className={clsx(
            "rounded-[14px]",
            section &&
              !tasks.length &&
              "grid min-h-12 place-items-center border border-dashed border-line before:text-[0.8125rem] before:text-ink-3 before:content-['Drag_a_task_here']",
          )}
        >
          {(t) => <TaskRow task={t} hide={view.kind === "class" ? "class" : undefined} longPress={!group.patch} />}
        </CellList>
      )}
      {open && adding && section && (
        <div className="mt-2">
          <QuickAdd small group={null} preset={{ ...view.preset, section: section.id }} onEscape={() => setAdding(false)} />
        </div>
      )}
      {open && tasks.length > limit && (
        <Button size="sm" variant="ghost" onClick={() => setLimit(limit + STEP * 2)} className="mt-1">
          Show more
        </Button>
      )}
    </section>
  );
}

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Book,
  Calendar,
  CalendarDays,
  CheckSquare,
  FileText,
  Home,
  ListTodo,
  Plus,
  StickyNote,
  Waypoints,
} from "lucide-react";
import clsx from "clsx";
import { createNotebook, fetchNotebooks } from "../lib/api";
import { formatCombo, useKeybindsStore, type KeybindId } from "../lib/keybinds";
import { useDailyNote } from "../lib/useDailyNote";
import { useUiStore } from "../stores/ui";
import { TitleDialog } from "./TitleDialog";

/** Main navigation and the create menu, in one floating bar. */
export function Dock() {
  const { pathname } = useLocation();
  const binds = useKeybindsStore((s) => s.binds);
  const activeNotebookId = useUiStore((s) => s.activeNotebookId);
  const { data: notebooks } = useQuery({ queryKey: ["notebooks"], queryFn: fetchNotebooks });
  const graphId = activeNotebookId ?? notebooks?.[0]?.id;

  const items: { to: string; label: string; icon: typeof Home; bind?: KeybindId }[] = [
    { to: "/", label: "Home", icon: Home, bind: "home" },
    { to: "/notebooks", label: "Notebooks", icon: Book, bind: "notebooks" },
    { to: "/quick-notes", label: "Quick notes", icon: StickyNote, bind: "quickNotes" },
    { to: "/calendar", label: "Calendar", icon: CalendarDays },
    { to: "/tasks", label: "Tasks", icon: CheckSquare, bind: "tasks" },
    { to: graphId ? `/notebooks/${graphId}/graph` : "/notebooks", label: "Links", icon: Waypoints, bind: "graph" },
  ];
  const active = pathname.endsWith("/graph")
    ? items.length - 1
    : items.findIndex(({ to }) => (to === "/" ? pathname === "/" : pathname.startsWith(to)));

  return (
    <nav
      aria-label="Main"
      className="glass-strong fixed bottom-5 left-1/2 z-40 flex w-max -translate-x-1/2 items-center gap-1.5 rounded-full
                 border border-border p-1.5"
    >
      <div
        className="slider w-[min(16.5rem,calc(100vw-5rem))] sm:w-[19.5rem]"
        data-none={active < 0}
        style={{ "--n": items.length, "--i": Math.max(active, 0), "--thumb": "var(--accent)" } as CSSProperties}
      >
        {items.map(({ to, label, icon: Icon, bind }, i) => (
          <Link
            key={label}
            to={to}
            aria-label={label}
            aria-current={i === active ? "page" : undefined}
            className={clsx(
              "grid h-10 place-items-center rounded-full transition-colors duration-300",
              i === active ? "text-surface-0" : "text-secondary hover:text-primary"
            )}
          >
            <Icon size={18} strokeWidth={1.75} />
            <span className="dock-tip">
              {label}
              {bind && <span className="ml-1.5 text-secondary">{formatCombo(binds[bind])}</span>}
            </span>
          </Link>
        ))}
      </div>
      <CreateMenu />
    </nav>
  );
}

function CreateMenu() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const daily = useDailyNote();
  const [open, setOpen] = useState(false);
  const [naming, setNaming] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const createNb = useMutation({
    mutationFn: createNotebook,
    onSuccess: (nb) => {
      void queryClient.invalidateQueries({ queryKey: ["notebooks"] });
      setNaming(false);
      navigate(`/notebooks/${nb.id}`);
    },
  });

  const items = [
    { label: "Today's note", icon: Calendar, onClick: () => daily.mutate() },
    { label: "Quick note", icon: FileText, onClick: () => navigate("/quick-notes?action=new-note") },
    { label: "New list", icon: ListTodo, onClick: () => navigate("/quick-notes?action=new-list") },
    { label: "New task", icon: CheckSquare, onClick: () => navigate("/tasks") },
    { label: "New notebook", icon: Book, onClick: () => setNaming(true) },
  ];

  return (
    <div ref={menuRef} className="relative">
      {open && (
        <div className="stagger absolute bottom-[calc(100%+0.9rem)] right-0 min-w-48 rounded-2xl border border-border bg-surface-1 p-1.5 shadow-pop">
          {items.map(({ label, icon: Icon, onClick }) => (
            <button
              key={label}
              type="button"
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-secondary hover:bg-accent-soft hover:text-primary"
              onClick={() => {
                setOpen(false);
                onClick();
              }}
            >
              <Icon size={15} className="text-accent" />
              {label}
            </button>
          ))}
        </div>
      )}
      <button
        type="button"
        aria-label="Create"
        aria-expanded={open}
        className="grid h-10 w-10 place-items-center rounded-full border border-accent/40 text-accent hover:bg-accent-soft"
        onClick={() => setOpen((v) => !v)}
      >
        <Plus size={18} className={clsx("transition-transform duration-300", open && "rotate-[135deg]")} />
        {!open && <span className="dock-tip">Create</span>}
      </button>
      <TitleDialog
        open={naming}
        onOpenChange={setNaming}
        heading="New notebook"
        submitLabel="Create"
        busy={createNb.isPending}
        error={createNb.error}
        onSubmit={(title) => createNb.mutate(title)}
      />
    </div>
  );
}

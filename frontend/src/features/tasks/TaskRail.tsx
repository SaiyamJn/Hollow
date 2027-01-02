"use client";

import { Plus } from "lucide-react";
import { RailChips, RailGroup, type RailItem } from "@/components/ui/Rail";
import { classMenu, labelMenu, newClass, newLabel } from "./listMenus";
import { useTaskViews, viewPath, type View } from "./views";

function useRail() {
  const { smart, classes, labels, view, setup, count } = useTaskViews();
  const item = (v: View): RailItem => ({
    href: viewPath(v.id),
    name: v.name,
    icon: v.icon,
    active: v.id === view.id,
    count: count(v),
    menu:
      v.kind === "class"
        ? classMenu(v.name, setup)
        : v.kind === "label"
          ? labelMenu(setup.labels.find((l) => `label:${l.id}` === v.id)!)
          : undefined,
  });
  return {
    smart: smart.map(item),
    classes: classes.map(item),
    labels: labels.map(item),
    addClass: () => void newClass(setup.classes).catch(() => undefined),
  };
}

/** Smart lists, classes and labels, in the sidebar. */
export function TaskRail() {
  const { smart, classes, labels, addClass } = useRail();
  return (
    <nav aria-label="Lists" className="mt-4 min-h-0 flex-1 overflow-y-auto fade-bottom px-3 pb-7">
      <RailGroup items={smart} />
      <RailGroup
        title="Classes"
        add={{ label: "New class", run: addClass }}
        items={classes}
        empty="Work, home, studies. One for each part of life."
      />
      <RailGroup
        title="Labels"
        add={{ label: "New label", run: () => void newLabel() }}
        items={labels}
        empty="Mark tasks across classes."
      />
    </nav>
  );
}

/** The same on phones, above the list. */
export function TaskChips() {
  const { smart, classes, labels, addClass } = useRail();
  return (
    <RailChips label="Lists" items={[...smart, ...classes, ...labels]}>
      <button
        type="button"
        onClick={addClass}
        className="flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-[0.8125rem] font-medium whitespace-nowrap text-ink-3 hover:text-ink"
      >
        <Plus size={14} /> Class
      </button>
    </RailChips>
  );
}

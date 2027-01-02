"use client";

import { Archive, StickyNote, Tag, Trash2 } from "lucide-react";
import { RailChips, RailGroup, type RailItem } from "@/components/ui/Rail";
import { useQueryParam } from "@/lib/nav";
import { useNotes } from "@/lib/notes";
import { allLabels, labelMenu } from "./labels";

export const notesPath = ({ label, archive }: { label?: string | null; archive?: boolean } = {}) =>
  archive ? "/quick-notes?view=archive" : label ? `/quick-notes?label=${encodeURIComponent(label)}` : "/quick-notes";

function useRail() {
  const { notes } = useNotes();
  const archive = useQueryParam("view") === "archive";
  const label = useQueryParam("label");
  const live = notes?.filter((n) => !n.archived);
  const places: RailItem[] = [
    { href: notesPath(), name: "Notes", icon: <StickyNote />, active: !archive && !label, count: live?.length },
  ];
  const labels = allLabels(notes).map<RailItem>((name) => ({
    href: notesPath({ label: name }),
    name,
    icon: <Tag />,
    active: label === name,
    count: live?.filter((n) => n.labels.includes(name)).length,
    menu: labelMenu(name, notes ?? []),
  }));
  const rest: RailItem[] = [
    { href: notesPath({ archive: true }), name: "Archive", icon: <Archive />, active: archive },
    { href: "/recycle-bin?tab=notes", name: "Recycle bin", icon: <Trash2 />, active: false },
  ];
  return { places, labels, rest };
}

export function NoteRail() {
  const { places, labels, rest } = useRail();
  return (
    <nav aria-label="Notes" className="mt-4 min-h-0 flex-1 overflow-y-auto fade-bottom px-3 pb-7">
      <RailGroup items={places} />
      <RailGroup title="Labels" items={labels} empty="Label a note, and it can be found here." />
      <RailGroup items={rest} />
    </nav>
  );
}

export function NoteChips() {
  const { places, labels, rest } = useRail();
  return <RailChips label="Notes" items={[...places, ...labels, rest[0]]} />;
}

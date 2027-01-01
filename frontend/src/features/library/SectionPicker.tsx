"use client";

import { Command } from "cmdk";
import { Lock } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import type { Section } from "@/lib/types";
import { matchWords } from "@/lib/match";
import { useNotebooks, usePicking } from "./actions";

/** Picks a section for a page. Mounted once, opened through actions.tsx. */
export function SectionPicker() {
  const { asking, open } = usePicking();
  const { data: notebooks } = useNotebooks();
  const done = (section: Section | null) => {
    asking?.resolve(section);
    usePicking.setState({ open: false });
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && done(null)} title={asking?.title ?? ""}>
      <Command loop label="Sections" filter={matchWords} className="-mx-2">
        <div className="px-2 pb-2">
          <Command.Input
            autoFocus
            placeholder="Find a section"
            className="h-10 w-full rounded-control bg-well px-3 text-sm ring-1 ring-line outline-none ring-inset focus:ring-2 focus:ring-accent"
          />
        </div>
        <Command.List className="max-h-[46dvh] overflow-y-auto overscroll-contain px-2">
          <Command.Empty className="py-8 text-center text-sm text-ink-2">No section with that name.</Command.Empty>
          {notebooks?.map((nb) => {
            const sections = nb.sections.filter((s) => s.id !== asking?.exclude);
            return (
              sections.length > 0 && (
                <Command.Group
                  key={nb.id}
                  heading={nb.title}
                  className="pb-2 [&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-ink-3"
                >
                  {sections.map((s) => (
                    <Command.Item
                      key={s.id}
                      value={s.id}
                      keywords={[s.title, nb.title]}
                      onSelect={() => done(s)}
                      className="flex h-10 cursor-pointer items-center gap-2 rounded-control px-2.5 text-sm data-[selected=true]:bg-well-strong"
                    >
                      <span className="min-w-0 flex-1 truncate">{s.title}</span>
                      {s.isLocked && <Lock size={13} className="text-ink-3" aria-label="Locked" />}
                      <span className="tabular text-xs text-ink-3">{s.pages.length}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              )
            );
          })}
        </Command.List>
      </Command>
    </Dialog>
  );
}

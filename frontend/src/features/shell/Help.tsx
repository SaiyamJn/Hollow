"use client";

import { Dialog } from "@/components/ui/Dialog";
import { Keys } from "@/features/settings/Shortcuts";
import { comboKeys, SHORTCUTS, useKeybinds } from "@/lib/keybinds";
import { useUi } from "@/stores/ui";

/** Keys that only mean something where they are used, so they can't be changed. */
const LOCAL: [string, [string, string[]][]][] = [
  [
    "Tasks",
    [
      ["Go through them", ["↑", "↓"]],
      ["Between columns", ["←", "→"]],
      ["Move it, on the board or in a list", ["Shift", "↑↓←→"]],
      ["Open", ["Enter"]],
      ["Complete", ["X"]],
      ["Star", ["S"]],
      ["My Day", ["T"]],
      ["Focus: Now, Anchor, Nudge, Later", ["1", "–", "4"]],
      ["Everything else", ["M"]],
      ["Add at the top", ["A"]],
      ["Look through this list", ["/"]],
      ["Delete", ["Del"]],
    ],
  ],
  [
    "Quick notes",
    [
      ["Go through them", ["↑", "↓", "←", "→"]],
      ["Take a note", ["A"]],
      ["Open", ["Enter"]],
      ["Select", ["X"]],
      ["Pin", ["P"]],
      ["Archive", ["E"]],
      ["Colour", ["1", "–", "9"]],
      ["Look through your notes", ["/"]],
      ["Delete", ["Del"]],
    ],
  ],
  [
    "Calendar",
    [
      ["Earlier, later", ["←", "→"]],
      ["Today", ["T"]],
      ["Month, week, agenda", ["M", "W", "A"]],
    ],
  ],
  [
    "Notebooks and the recycle bin",
    [
      ["Go through them", ["↑", "↓"]],
      ["Open", ["Enter"]],
      ["Everything else", ["M"]],
      ["Delete", ["Del"]],
      ["Restore from the bin", ["R"]],
    ],
  ],
];

const Row = ({ label, keys }: { label: string; keys: string[] }) => (
  <li className="flex min-h-9 items-center justify-between gap-4 text-sm">
    <span className="text-ink-2">{label}</span>
    <Keys keys={keys} />
  </li>
);

/** Every key at a glance. */
export default function Help() {
  const { set } = useUi();
  const binds = useKeybinds((s) => s.binds);
  return (
    <Dialog
      open
      onOpenChange={() => set({ helpOpen: false })}
      title="Keyboard shortcuts"
      description="They act on what has the focus, or else on what you point at. Change the ones for everywhere in Settings."
      width="lg"
    >
      <div className="gap-x-10 sm:columns-2">
        <section className="mb-6 break-inside-avoid">
          <h3 className="mb-1.5 text-[0.8125rem] text-accent-ink">Everywhere</h3>
          <ul>
            {SHORTCUTS.map((s) => (
              <Row key={s.id} label={s.label} keys={comboKeys(binds[s.id])} />
            ))}
          </ul>
        </section>
        {LOCAL.map(([name, rows]) => (
          <section key={name} className="mb-6 break-inside-avoid">
            <h3 className="mb-1.5 text-[0.8125rem] text-accent-ink">{name}</h3>
            <ul>
              {rows.map(([label, keys]) => (
                <Row key={label} label={label} keys={keys} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Dialog>
  );
}

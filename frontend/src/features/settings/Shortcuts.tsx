import clsx from "clsx";
import { RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { comboFrom, comboKeys, SHORTCUTS, useKeybinds, type ShortcutId } from "@/lib/keybinds";
import { Part } from "./parts";

export const Keys = ({ keys }: { keys: string[] }) => (
  <span className="flex gap-1">
    {keys.map((k) => (
      <kbd
        key={k}
        className="grid h-6.5 min-w-6.5 place-items-center rounded-[7px] bg-raised px-1.5 font-sans text-xs text-ink-2 shadow-lift"
      >
        {k}
      </kbd>
    ))}
  </span>
);

export function Shortcuts() {
  const { binds, setBind, reset } = useKeybinds();
  const [recording, setRecording] = useState<ShortcutId | null>(null);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    if (!recording) return;
    // The app's own shortcuts stand back while new keys are picked.
    document.body.dataset.recordingKeybind = "1";
    function onKey(e: KeyboardEvent) {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") return setRecording(null);
      const combo = comboFrom(e);
      if (!combo) return;
      // Tab, Enter and the arrows by themselves are how the keyboard gets around.
      if (combo.key.length > 1 && !combo.mod && !combo.alt && !/^f\d+$/.test(combo.key))
        return setProblem("That key is needed by itself. Hold Ctrl or Alt with it.");
      const taken = setBind(recording!, combo);
      if (taken) return setProblem(`“${SHORTCUTS.find((s) => s.id === taken)!.label}” already uses that.`);
      setRecording(null);
    }
    const stop = () => setRecording(null);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("blur", stop);
    return () => {
      delete document.body.dataset.recordingKeybind;
      setProblem("");
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("blur", stop);
    };
  }, [recording, setBind]);

  return (
    <Part title="Shortcuts" hint="Pick one, then press the keys you want. Kept on this device.">
      <ul className="-my-1.5">
        {SHORTCUTS.map(({ id, label }) => (
          <li key={id}>
            <button
              type="button"
              aria-pressed={recording === id}
              onClick={() => setRecording(recording === id ? null : id)}
              className={clsx(
                "-mx-2.5 flex min-h-10 w-[calc(100%+1.25rem)] items-center gap-4 rounded-control px-2.5 py-1.5 text-left text-sm transition-colors",
                recording === id ? "bg-well-strong" : "hover:bg-well",
              )}
            >
              <span className="flex-1">{label}</span>
              {recording === id ? (
                <span role="status" className={problem ? "text-danger" : "text-accent-ink"}>
                  {problem || "Press the keys"}
                </span>
              ) : (
                <Keys keys={comboKeys(binds[id])} />
              )}
            </button>
          </li>
        ))}
      </ul>
      <Button variant="ghost" size="sm" className="mt-3 -ml-3" icon={<RotateCcw size={14} />} onClick={reset}>
        Reset shortcuts
      </Button>
    </Part>
  );
}

import { ChevronDown } from "lucide-react";
import clsx from "clsx";
import { askText } from "@/components/ui/ask";
import { ApiError } from "@/lib/api";
import { useOnline } from "@/lib/hooks";
import { on, post } from "./bridge";

/** Settles only when it didn't work. Otherwise Hollow starts again, on the other server. */
const connect = (address: string) =>
  new Promise((_, reject) => {
    const off = on("server", ({ error }) => {
      off();
      reject(new ApiError(0, error));
    });
    post({ type: "server", address });
  });

const change = () =>
  void askText({
    title: "Where is your Hollow?",
    description: "The address you open it with in a browser, like notes.example.com or 192.168.1.20.",
    label: "Address",
    action: "Connect",
    initial: location.host,
    submit: connect,
  });

/** Which server this phone talks to. */
export function Server() {
  const online = useOnline();
  return (
    <button
      type="button"
      onClick={change}
      className="absolute top-[calc(var(--inset-top)+0.75rem)] right-3 z-10 flex h-11 max-w-[60%] items-center gap-2 rounded-control px-3 text-[0.8125rem] text-ink-2"
    >
      <span aria-hidden className={clsx("size-1.5 shrink-0 rounded-[2px]", online ? "bg-accent" : "bg-(--focus-swift)")} />
      <span className="sr-only">Server: </span>
      <span className="truncate">{location.host}</span>
      {!online && <span className="sr-only">, can’t be reached</span>}
      <ChevronDown size={14} className="shrink-0 text-ink-3" />
    </button>
  );
}

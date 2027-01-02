"use client";

import clsx from "clsx";
import { ArrowDown, Lock } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { buttonClass } from "@/components/ui/Button";
import { Mark } from "@/components/ui/Mark";
import { FOCUS, focusColor } from "@/lib/focus";
import { useSignUpOpen } from "./forms";
import { Wordmark } from "./Outside";

export function Landing() {
  return (
    <>
      <header className="absolute inset-x-0 top-0 z-10 flex items-center justify-between p-5 sm:px-10 sm:py-7 lg:px-[7.5vw]">
        <Wordmark />
        <Link href="/login" className={clsx(buttonClass("ghost"), "-mr-3")}>
          Sign in
        </Link>
      </header>

      <section className="relative flex min-h-dvh flex-col justify-end px-6 pb-20 sm:px-10 lg:justify-center lg:px-[7.5vw] lg:pb-0">
        <div className="max-w-[40rem] animate-rise">
          <h1 className="text-[clamp(3rem,8.2vw,6.25rem)] leading-[0.96] tracking-[-0.05em]">Room to think</h1>
          <p className="mt-5 max-w-[30rem] text-lg leading-relaxed text-pretty text-ink-2 sm:text-xl">
            Notebooks, notes and tasks in one quiet place, on a server you own.
          </p>
          <Start className="mt-9" />
        </div>
        <a
          href="#inside"
          aria-label="See what is inside"
          className="absolute bottom-7 left-6 grid size-10 place-items-center rounded-control text-ink-3 transition-colors hover:bg-well hover:text-ink max-lg:hidden lg:left-[calc(7.5vw-11px)]"
        >
          <ArrowDown size={18} />
        </a>
      </section>

      <main
        id="inside"
        className="relative z-10 mx-1.5 mb-1.5 scroll-mt-2 overflow-hidden rounded-opening bg-opening shadow-carve sm:mx-2.5 sm:mb-2.5"
      >
        <section className="px-6 pt-20 sm:px-10 lg:px-[7vw] lg:pt-28">
          <Words title="Everything has its place">
            Notebooks for what you know. Quick notes for what crosses your mind. A board for what you are in the middle of.
          </Words>
          <DemoBoard />
          <DemoNotes />
        </section>

        <div className="grid gap-x-16 gap-y-20 px-6 pt-20 sm:px-10 lg:grid-cols-2 lg:px-[7vw] lg:pt-28">
          <section className="flex flex-col">
            <Words title="Sort it once, then do it">
              Say what is important and what is urgent. Lists, boards and the calendar all follow.
            </Words>
            <DemoTasks />
          </section>
          <section className="flex flex-col">
            <Words title="Locked means locked">
              Put a password on a section and what you write there is encrypted with it. Hollow never stores the password, so
              nobody can look it up later. Not even you.
            </Words>
            <DemoLock />
          </section>
        </div>

        <section className="px-6 pt-20 sm:px-10 lg:px-[7vw] lg:pt-28">
          <dl className="grid gap-x-10 gap-y-9 border-t border-line pt-10 sm:grid-cols-2 lg:grid-cols-4">
            {FACTS.map(([term, text]) => (
              <div key={term}>
                <dt className="text-[1.0625rem] font-medium tracking-[-0.015em]">{term}</dt>
                <dd className="mt-1.5 text-[0.9375rem] leading-relaxed text-pretty text-ink-2">{text}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="flex flex-col items-center px-6 pt-28 pb-24 text-center">
          <Mark size={44} />
          <h2 className="mt-7 text-[clamp(2rem,4.5vw,3.25rem)] leading-tight tracking-[-0.04em]">Make some space</h2>
          <Start className="mt-8 justify-center" />
        </section>
      </main>
    </>
  );
}

const FACTS = [
  ["Yours", "It runs on your own computer or server, and one button saves a copy of everything."],
  ["Everywhere", "The web app and the phone app share one account and stay in step as you type."],
  ["Offline too", "Keep writing without a connection. It is sent when you are back."],
  ["Hard to lose", "What you delete waits a week in the recycle bin, whole notebooks included."],
];

function Start({ className }: { className?: string }) {
  const open = useSignUpOpen();
  return (
    <div className={clsx("flex flex-wrap gap-3", className)}>
      {open && (
        <Link href="/register" className={buttonClass("primary", "lg")}>
          Create an account
        </Link>
      )}
      <Link href="/login" className={buttonClass(open ? "secondary" : "primary", "lg")}>
        Sign in
      </Link>
    </div>
  );
}

const Words = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="max-w-[34rem]">
    <h2 className="text-[clamp(1.75rem,3.4vw,2.625rem)] leading-[1.1] tracking-[-0.04em]">{title}</h2>
    <p className="mt-4 text-base leading-relaxed text-pretty text-ink-2 sm:text-[1.0625rem]">{children}</p>
  </div>
);

// ── Things to look at ──

const COLUMNS = ["To do", "In progress", "Done"];
const CARDS: [title: string, label: string, color: string, column: number][] = [
  ["Order the terrazzo samples", "Errand", "orange", 0],
  ["Write the opening chapter", "Writing", "purple", 0],
  ["Plan the spring beds", "Garden", "green", 1],
  ["Three directions for the logo", "Studio", "blue", 1],
  ["Book train seats", "Errand", "orange", 2],
];

/** A small board that works: each card moves on when it is pressed. */
function DemoBoard() {
  const [at, setAt] = useState(CARDS.map(([, , , column]) => column));
  return (
    <div role="group" aria-label="Example board" className="mt-10 grid gap-3 sm:grid-cols-3">
      {COLUMNS.map((name, column) => (
        <section key={name} className="rounded-[18px] bg-well p-2.5 pb-3 ring-1 ring-line ring-inset sm:min-h-80">
          <h3 className="flex items-center gap-2 px-2 pt-1 pb-3 text-sm font-semibold">
            {name}
            <span className="font-normal tabular text-ink-3">{at.filter((c) => c === column).length}</span>
          </h3>
          <ul className="space-y-2">
            {CARDS.map(
              ([title, label, color], i) =>
                at[i] === column && (
                  <li key={title} className="animate-rise">
                    <button
                      type="button"
                      aria-label={`${title}. Move it on from ${name}`}
                      onClick={() => setAt(at.map((c, j) => (j === i ? (c + 1) % COLUMNS.length : c)))}
                      className="w-full rounded-[14px] bg-raised p-3.5 text-left shadow-lift transition-[box-shadow,translate] hover:-translate-y-0.5 hover:shadow-raise"
                    >
                      <span data-color={color} className="inline-block rounded-full px-2 py-0.5 text-[0.6875rem] font-medium tag">
                        {label}
                      </span>
                      <span className={clsx("mt-2 block text-[0.9375rem] leading-snug", column === 2 && "text-ink-3 line-through")}>{title}</span>
                    </button>
                  </li>
                ),
            )}
          </ul>
        </section>
      ))}
    </div>
  );
}

const NOTES: [text: string, color: string][] = [
  ["Oat milk, lemons, the good bread", "yellow"],
  ["Ask Ana about the cabin in May", "blue"],
  ["A door that is also a shelf?", "pink"],
  ["Gate code is on the fridge", "green"],
  ["Film: the one with the lighthouse", "purple"],
];

const DemoNotes = () => (
  <ul aria-label="Example notes" className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
    {NOTES.map(([text, color], i) => (
      <li key={text} className={clsx("rounded-[18px] p-4 text-[0.9375rem] leading-snug shadow-lift sm:min-h-32 paper", `c-${color}`, i === 4 && "max-sm:col-span-2")}>
        {text}
      </li>
    ))}
  </ul>
);

const TASKS: Record<string, [string, boolean][]> = {
  critical: [
    ["Send the permit form", false],
    ["Call the plumber", true],
  ],
  steady: [
    ["Plan the spring beds", false],
    ["Write to Ana", false],
  ],
  swift: [["Book train seats", false]],
  quiet: [
    ["Sort old photos", false],
    ["Try the rye recipe", false],
  ],
};

function DemoTasks() {
  return (
    <ul aria-label="Example tasks" className="mt-auto grid gap-2.5 pt-9 sm:grid-cols-2">
      {FOCUS.map(({ id, label, hint }) => (
        <li key={id} className="rounded-card bg-well p-4 pb-5 ring-1 ring-line ring-inset sm:min-h-38">
          <p className="flex items-center gap-2 text-sm font-medium">
            <span aria-hidden className="size-2 rounded-[2.5px]" style={{ background: focusColor(id) }} />
            {label}
            <span className="ml-auto text-xs font-normal text-ink-3">{hint}</span>
          </p>
          <ul className="mt-3 space-y-2">
            {TASKS[id].map(([title, done]) => (
              <li key={title} className="flex items-center gap-2.5 text-[0.9375rem]">
                <span
                  aria-hidden
                  className={clsx(
                    "grid size-4.5 shrink-0 place-items-center rounded-[5px]",
                    done ? "bg-accent" : "ring-[1.5px] ring-inset",
                  )}
                  style={done ? undefined : ({ "--tw-ring-color": focusColor(id) } as React.CSSProperties)}
                >
                  {done && (
                    <svg viewBox="0 0 12 12" className="size-3 fill-none stroke-on-accent stroke-2">
                      <path d="m2.5 6.2 2.3 2.3 4.7-5" />
                    </svg>
                  )}
                </span>
                <span className={clsx(done && "text-ink-3 line-through")}>{title}</span>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

function DemoLock() {
  return (
    <div aria-hidden className="mt-auto pt-9">
      <div className="flex min-h-78.5 flex-col items-center justify-center rounded-card bg-well p-6 ring-1 ring-line ring-inset">
        <Mark size={84} lit={false} className="text-ink-3/50" />
        <p className="mt-6 text-base font-medium">Journal is locked</p>
        <div className="mt-4 flex h-11 w-full max-w-64 items-center gap-2.5 rounded-control bg-raised px-3.5 shadow-lift">
          <Lock size={14} className="text-ink-3" />
          <span className="flex gap-1.5">
            {Array.from({ length: 9 }, (_, i) => (
              <span key={i} className="size-1.5 rounded-[2px] bg-ink-2" />
            ))}
          </span>
          <span className="ml-0.5 h-5 w-px animate-pulse bg-accent" />
        </div>
      </div>
    </div>
  );
}

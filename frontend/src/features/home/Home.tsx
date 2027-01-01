"use client";

import { useQuery } from "@tanstack/react-query";
import { CalendarHeart, FileText, Lock, Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Link } from "@/components/ui/Link";
import { Empty, Rows } from "@/components/ui/States";
import { newNotebook, notebookSealed, openJournal, plural, sectionSealed, useNotebooks } from "@/features/library/actions";
import { Capture } from "@/features/notes/Capture";
import { newTask } from "@/features/shell/newMenu";
import { Screen } from "@/features/shell/Screen";
import { TaskRow } from "@/features/tasks/TaskRow";
import { fetchRecentPages } from "@/lib/api";
import { addDays, ago, fmt, pageTitle, startOfDay } from "@/lib/dates";
import { useNow } from "@/lib/hooks";
import { keys } from "@/lib/query";
import { notebookPath, pagePath } from "@/lib/routes";
import { doneToday, dueToday } from "@/lib/taskLists";
import type { Task } from "@/lib/types";
import { useTasks } from "@/lib/useTasks";
import { useUser } from "@/stores/auth";
import { useUnlock } from "@/stores/unlock";
import { MarkScene } from "@/three/later";


function greeting(hour: number) {
  if (hour < 5) return "Still up";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function summary(tasks: Task[] | undefined, left: number, done: number) {
  if (!tasks) return " ";
  if (left && done) return `${plural(left, "task")} left today, ${done} done.`;
  if (left) return `${plural(left, "task")} for today.`;
  if (done) return "Everything for today is done.";
  return "Nothing due today.";
}

export default function Home() {
  const user = useUser();
  const now = useNow();
  const { data: tasks } = useTasks();
  const [pulse, setPulse] = useState(0);
  const { data: notebooks } = useNotebooks();

  const due = dueToday(tasks, now);
  const done = doneToday(tasks, now).length;
  const share = due.length + done ? done / (due.length + done) : 0;

  return (
    <Screen title="Home" quiet>
      <div className="grid items-center gap-x-10 md:grid-cols-[1fr_21rem] lg:pt-2">
        <div className="relative h-52 max-md:-mt-10 md:order-last md:h-88">
          <MarkScene fill={0.12 + share * 0.88} power={0.55 + share * 0.45} pulse={pulse + done} />
        </div>
        <div className="animate-rise">
          <p className="text-sm text-ink-2">{fmt.full(now)}</p>
          <h1 className="mt-1.5 text-[2.25rem] leading-[1.08] tracking-[-0.045em] sm:text-[2.875rem]">
            {greeting(now.getHours())},<br />
            {user.name.split(" ")[0]}
          </h1>
          <p className="mt-3 text-[0.9375rem] text-ink-2">{summary(tasks, due.length, done)}</p>
          <Capture onCaptured={() => setPulse((n) => n + 1)} className="mt-7" />
        </div>
      </div>

      {notebooks?.length === 0 && !tasks?.length ? (
        <Empty
          className="mt-6"
          title="This is the start"
          action={
            <>
              <Button variant="primary" icon={<Plus size={16} />} onClick={() => void newNotebook()}>
                Create a notebook
              </Button>
              <Button onClick={newTask}>Add a task</Button>
            </>
          }
        >
          Notebooks hold sections, sections hold pages. Tasks and quick notes live next to them.
        </Empty>
      ) : (
        <div className="mt-10 grid gap-x-14 gap-y-12 md:mt-12 md:grid-cols-2">
          <Today tasks={tasks} due={due} now={now} />
          <Recent />
        </div>
      )}
    </Screen>
  );
}

const ROWS = 6;

function Today({ tasks, due, now }: { tasks: Task[] | undefined; due: Task[]; now: Date }) {
  const tomorrow = addDays(startOfDay(now), 1);
  // A quiet day leaves room for what comes next, or has no date at all.
  const next = (tasks ?? [])
    .filter((t) => !t.done && !due.some((d) => d.id === t.id) && !(t.repeatRule && t.dueAt && new Date(t.dueAt) >= tomorrow))
    .sort((a, b) => Number(b.starred) - Number(a.starred) || (a.dueAt ?? "9").localeCompare(b.dueAt ?? "9"))
    .slice(0, Math.max(0, 4 - due.length));

  return (
    <section>
      <SectionTitle href="/tasks" link="All tasks">
        Today
      </SectionTitle>
      {!tasks ? (
        <Rows count={4} />
      ) : (
        <>
          <ul>
            {due.slice(0, ROWS).map((t) => (
              <li key={t.id}>
                <TaskRow task={t} compact />
              </li>
            ))}
          </ul>
          {due.length > ROWS && (
            <Link href="/tasks" className="mt-1 inline-block text-[0.8125rem] text-ink-2 hover:text-ink">
              {due.length - ROWS} more
            </Link>
          )}
          {due.length === 0 && <p className="py-2 text-sm text-ink-2">Nothing due. The day is yours.</p>}
          {next.length > 0 && (
            <>
              <h3 className="mt-5 mb-1 text-[0.8125rem] font-medium tracking-normal text-ink-3">Up next</h3>
              <ul>
                {next.map((t) => (
                  <li key={t.id}>
                    <TaskRow task={t} compact />
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  );
}

function Recent() {
  const passwords = useUnlock((s) => s.passwords);
  const { data: pages, isLoading } = useQuery({ queryKey: keys.recent, queryFn: () => fetchRecentPages() });

  // Something locked shows up once, without giving away what is inside.
  const seen = new Set<string>();
  const list = (pages ?? []).flatMap((p) => {
    const { notebookId, notebook } = p.section;
    const sealed = notebookSealed({ id: notebookId, isLocked: notebook.isLocked }, passwords)
      ? { id: notebookId, title: notebook.title, where: "Locked notebook" }
      : sectionSealed(p.section, passwords) && { id: p.section.id, title: p.section.title, where: "Locked section" };
    if (!sealed) {
      return {
        id: p.id,
        title: pageTitle(p.title),
        where: `${notebook.title} / ${p.section.title}`,
        href: pagePath({ id: p.id, sectionId: p.section.id, notebookId }),
        at: p.updatedAt,
        locked: p.section.isLocked,
      };
    }
    if (seen.has(sealed.id)) return [];
    seen.add(sealed.id);
    return { ...sealed, href: notebookPath(notebookId), at: p.updatedAt, locked: true };
  });

  return (
    <section>
      <SectionTitle href="/notebooks" link="All notebooks">
        Recent pages
      </SectionTitle>
      {isLoading ? (
        <Rows count={4} />
      ) : (
        <ul>
          {list.slice(0, ROWS).map((p) => (
            <li key={p.id}>
              <Link href={p.href} className="-mx-2.5 flex items-center gap-3.5 rounded-[12px] px-2.5 py-2.5 transition-colors hover:bg-well">
                <span className="grid size-8 shrink-0 place-items-center rounded-[9px] bg-well text-ink-3">
                  {p.locked ? <Lock size={14} aria-label="Locked" /> : <FileText size={14} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[0.9375rem] leading-snug">{p.title}</span>
                  <span className="block truncate text-[0.8125rem] text-ink-3">{p.where}</span>
                </span>
                <span className="shrink-0 text-xs tabular text-ink-3">{ago(p.at)}</span>
              </Link>
            </li>
          ))}
          {list.length === 0 && <li className="py-2 text-sm text-ink-2">Pages you write show up here.</li>}
        </ul>
      )}
      <Button size="sm" icon={<CalendarHeart size={15} />} onClick={() => void openJournal()} className="mt-4">
        Today’s journal
      </Button>
    </section>
  );
}

function SectionTitle({ children, href, link }: { children: string; href: string; link: string }) {
  return (
    <div className="mb-2 flex items-baseline justify-between">
      <h2 className="text-lg">{children}</h2>
      <Link href={href} className="text-[0.8125rem] text-ink-3 transition-colors hover:text-ink">
        {link}
      </Link>
    </div>
  );
}

"use client";

import clsx from "clsx";
import { ChevronsUpDown, Maximize, Minus, Notebook as NotebookIcon, Plus } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button, buttonClass, IconButton } from "@/components/ui/Button";
import { Link } from "@/components/ui/Link";
import { Loading } from "@/components/ui/Mark";
import { Menu } from "@/components/ui/Menu";
import { Empty, Failed } from "@/components/ui/States";
import { newPage, newSection, pageCount, plural, sectionSealed, unlockWith, useNotebooks } from "@/features/library/actions";
import { library, NotebookGate } from "@/features/library/NotebookGate";
import { Screen } from "@/features/shell/Screen";
import { fetchGraph } from "@/lib/api";
import { ago, pageTitle } from "@/lib/dates";
import { useWide } from "@/lib/hooks";
import { go } from "@/lib/nav";
import { part } from "@/lib/part";
import { keys } from "@/lib/query";
import { mapPath, notebookPath, pagePath } from "@/lib/routes";
import type { Notebook } from "@/lib/types";
import { useUnlock } from "@/stores/unlock";
import type { CabinetHandle } from "@/three/CabinetScene";

const CabinetScene = part(() => import("@/three/CabinetScene"), <Loading />);

const WEEK = 7 * 86_400_000;
/** Pages glow for a week after they change, a little less every day. */
const glow = (updatedAt: string) => {
  const age = (Date.now() - new Date(updatedAt).getTime()) / WEEK;
  return age < 1 ? 1 - age * 0.6 : 0;
};

export default function MapScreen() {
  return <NotebookGate>{(notebook) => <NotebookMap key={notebook.id} notebook={notebook} />}</NotebookGate>;
}

/** A notebook seen from outside: its sections as niches, its pages in them, and what links to what. */
function NotebookMap({ notebook }: { notebook: Notebook }) {
  const { data: notebooks } = useNotebooks();
  const { data: graph, error, refetch } = useQuery({
    queryKey: keys.graph(notebook.id),
    queryFn: () => fetchGraph(notebook.id),
  });
  const passwords = useUnlock((s) => s.passwords);
  const wide = useWide();
  const handle = useRef<CabinetHandle>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [flat, setFlat] = useState(false);

  const { sections, pages, links } = useMemo(() => {
    const sections = notebook.sections.map((s) => ({ id: s.id, title: s.title, sealed: sectionSealed(s, passwords) }));
    const pages = notebook.sections.flatMap((s, section) =>
      sections[section].sealed
        ? []
        : s.pages.map((p) => ({
            id: p.id,
            title: pageTitle(p.title),
            href: pagePath({ id: p.id, sectionId: s.id, notebookId: notebook.id }),
            section,
            light: glow(p.updatedAt),
            updatedAt: p.updatedAt,
          }))
    );
    const place = new globalThis.Map(pages.map((p, i) => [p.id, i]));
    const seen = new Set<string>();
    const links = (graph?.edges ?? []).flatMap(({ source, target }): [number, number][] => {
      const a = place.get(source);
      const b = place.get(target);
      if (a === undefined || b === undefined || a === b) return [];
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (seen.has(key)) return [];
      seen.add(key);
      return [[a, b]];
    });
    return { sections, pages, links };
  }, [notebook, passwords, graph]);

  const unlockSection = (i: number) => void unlockWith("sections", notebook.sections[i]);
  const open = (i: number, newTab: boolean) => (newTab ? window.open(pages[i].href, "_blank") : go(pages[i].href));
  const chosen = picked !== null ? pages[picked] : undefined;
  const linksOf = (i: number) => links.filter((pair) => pair.includes(i)).length;

  const switcher = (notebooks?.length ?? 0) > 1 && (
    <Menu
      label="Map of another notebook"
      items={notebooks!.map((nb) => ({
        label: nb.title,
        icon: <NotebookIcon />,
        checked: nb.id === notebook.id,
        onSelect: () => go(mapPath(nb.id), { replace: true }),
      }))}
      trigger={
        <IconButton label="Another notebook">
          <ChevronsUpDown />
        </IconButton>
      }
    />
  );

  const empty = pageCount(notebook) === 0;
  return (
    <Screen
      title="Map"
      crumbs={[...library, { label: notebook.title, href: notebookPath(notebook.id) }]}
      actions={switcher}
      width={empty || flat ? "narrow" : "full"}
    >
      {empty ? (
        <Empty
          title="Nothing to map yet"
          action={
            <Button
              variant="primary"
              onClick={() => void (notebook.sections[0] ? newPage(notebook.sections[0]) : newSection(notebook))}
            >
              {notebook.sections[0] ? "Write a page" : "New section"}
            </Button>
          }
        >
          Pages show up here, with threads between the ones that link to each other.
        </Empty>
      ) : error && !graph ? (
        <Failed error={error} what="the map" retry={() => void refetch()} />
      ) : flat ? (
        <FlatMap notebook={notebook} sections={sections} pages={pages} unlock={unlockSection} />
      ) : (
        <div className="absolute inset-0">
          {graph ? (
            <CabinetScene
              sections={sections}
              pages={pages}
              links={links}
              picked={picked}
              onPick={setPicked}
              onOpen={open}
              onUnlock={unlockSection}
              inset={wide ? { top: 64, bottom: 76, side: 40 } : { top: 60, bottom: 150, side: 16 }}
              handle={handle}
              onFail={() => setFlat(true)}
            />
          ) : (
            <Loading label="Loading the map" />
          )}

          <div className="pointer-events-none absolute inset-x-5 bottom-[calc(var(--tabbar)+14px)] flex items-end justify-between gap-4 lg:bottom-5">
            {chosen ? (
              <div className="pointer-events-auto flex min-w-0 flex-1 animate-rise items-center gap-3 rounded-card bg-raised py-3 pr-3 pl-4 shadow-raise">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[0.9375rem] font-medium">{chosen.title}</p>
                  <p className="truncate text-[0.8125rem] text-ink-3">
                    {plural(linksOf(picked!), "link")}, changed {ago(chosen.updatedAt)}
                  </p>
                </div>
                <Link href={chosen.href} className={buttonClass("primary")}>
                  Open
                </Link>
              </div>
            ) : (
              <p className="max-w-md text-[0.8125rem] leading-relaxed text-ink-3">
                {plural(pages.length, "page")}, {plural(links.length, "link")}.{" "}
                {links.length ? "The lit ones changed this week." : "Type [[ in a page to link it to another."}
              </p>
            )}
            <div className={clsx("pointer-events-auto flex shrink-0 rounded-card bg-raised p-1 shadow-lift", chosen && "max-lg:hidden")}>
              <IconButton label="Zoom out" size="sm" onClick={() => handle.current?.zoom(0.72)}>
                <Minus />
              </IconButton>
              <IconButton label="Show everything" size="sm" onClick={() => handle.current?.fit()}>
                <Maximize />
              </IconButton>
              <IconButton label="Zoom in" size="sm" onClick={() => handle.current?.zoom(1.4)}>
                <Plus />
              </IconButton>
            </div>
          </div>
        </div>
      )}
    </Screen>
  );
}

/** The same notebook as plain lists, for browsers that can't draw in 3D. */
function FlatMap({
  notebook,
  sections,
  pages,
  unlock,
}: {
  notebook: Notebook;
  sections: { id: string; title: string; sealed: boolean }[];
  pages: { id: string; title: string; href: string; section: number }[];
  unlock: (section: number) => void;
}) {
  return (
    <>
      <p className="mb-6 text-sm text-ink-2">This browser can’t draw the map, so here is {notebook.title} as a list.</p>
      {sections.map((s, i) => (
        <section key={s.id} className="mb-6">
          <h2 className="mb-1.5 text-base">{s.title}</h2>
          {s.sealed ? (
            <Button size="sm" onClick={() => unlock(i)}>
              Unlock
            </Button>
          ) : (
            <ul>
              {pages
                .filter((p) => p.section === i)
                .map((p) => (
                  <li key={p.id}>
                    <Link href={p.href} className="block py-1.5 text-[0.9375rem] text-ink-2 hover:text-ink">
                      {p.title}
                    </Link>
                  </li>
                ))}
            </ul>
          )}
        </section>
      ))}
    </>
  );
}

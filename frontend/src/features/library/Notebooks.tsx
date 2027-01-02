"use client";

import { Ellipsis, Lock, Plus } from "lucide-react";
import { Button, IconButton } from "@/components/ui/Button";
import { Link } from "@/components/ui/Link";
import { Menu, RightClick } from "@/components/ui/Menu";
import { Empty, Failed } from "@/components/ui/States";
import { Heading, Screen } from "@/features/shell/Screen";
import { pageTitle } from "@/lib/dates";
import { useItemKeys } from "@/lib/itemKeys";
import { notebookPath, pagePath } from "@/lib/routes";
import type { Notebook } from "@/lib/types";
import { useUnlock } from "@/stores/unlock";
import { newNotebook, notebookMenu, notebookSealed, pageCount, plural, sectionSealed, trashNotebook, useNotebooks } from "./actions";

export default function Notebooks() {
  const { data: notebooks, error, refetch } = useNotebooks();
  useItemKeys({
    delete: (id) => {
      const notebook = notebooks?.find((n) => n.id === id);
      if (notebook) void trashNotebook(notebook);
    },
  });
  const pages = notebooks?.reduce((n, nb) => n + pageCount(nb), 0) ?? 0;
  return (
    <Screen title="Notebooks" quiet>
      <Heading
        sub={notebooks && notebooks.length > 0 && `${plural(notebooks.length, "notebook")}, ${plural(pages, "page")}`}
        aside={
          <Button variant="primary" icon={<Plus size={16} />} onClick={() => void newNotebook()}>
            New notebook
          </Button>
        }
      >
        Notebooks
      </Heading>
      {!notebooks ? (
        error ? (
          <Failed error={error} what="your notebooks" retry={() => void refetch()} />
        ) : (
          <div role="status" aria-label="Loading" className={grid}>
            {[0, 1, 2].map((i) => (
              <div key={i} className="aspect-[5/4] animate-shimmer rounded-[20px] bg-well" />
            ))}
          </div>
        )
      ) : notebooks.length === 0 ? (
        <Empty
          title="No notebooks yet"
          action={
            <Button variant="primary" onClick={() => void newNotebook()}>
              Create the first one
            </Button>
          }
        >
          One per project, subject or season. Sections and pages go inside.
        </Empty>
      ) : (
        <ul className={grid}>
          {notebooks.map((nb) => (
            <Tile key={nb.id} notebook={nb} />
          ))}
        </ul>
      )}
    </Screen>
  );
}

const grid = "grid gap-4 sm:grid-cols-2 sm:gap-5 xl:grid-cols-3";

/** A notebook as a frame. Its opening shows what was written last. */
function Tile({ notebook }: { notebook: Notebook }) {
  const passwords = useUnlock((s) => s.passwords);
  const sealed = notebookSealed(notebook, passwords);
  const menu = notebookMenu(notebook, passwords);
  const latest = notebook.sections
    .filter((s) => !sectionSealed(s, passwords))
    .flatMap((s) => s.pages.map((p) => ({ ...p, sectionId: s.id, notebookId: notebook.id })))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 4);

  return (
    <RightClick items={menu}>
      <li className="group/tile relative flex flex-col rounded-[20px] bg-frame p-2 shadow-lift transition-shadow duration-200 hover:shadow-raise">
        {/* The whole tile opens the notebook; the pages inside are links of their own. */}
        <Link
          href={notebookPath(notebook.id)}
          aria-label={notebook.title}
          data-item={notebook.id}
          className="absolute inset-0 rounded-[20px] focus-visible:outline-offset-2"
        />
        <div className="h-36 overflow-hidden rounded-[13px] bg-opening p-2 shadow-carve">
          {sealed ? (
            <div className="grid h-full place-items-center">
              <span className="grid size-11 place-items-center rounded-[12px] bg-well text-ink-3">
                <Lock size={18} />
              </span>
            </div>
          ) : latest.length ? (
            <ul className="fade-bottom h-full">
              {latest.map((p) => (
                <li key={p.id}>
                  <Link
                    href={pagePath(p)}
                    className="relative flex h-8 items-center gap-2.5 rounded-[9px] px-2.5 text-[0.8125rem] text-ink-2 transition-colors hover:bg-well hover:text-ink"
                  >
                    <span aria-hidden className="size-1 shrink-0 rounded-[1.5px] bg-ink-3/50" />
                    <span className="truncate">{pageTitle(p.title)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="grid h-full place-items-center text-[0.8125rem] text-ink-3">{pageCount(notebook) ? "Locked" : "Empty"}</p>
          )}
        </div>
        <div className="flex items-center gap-2 pt-2.5 pr-1 pb-1.5 pl-2.5">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[0.9375rem] leading-snug">{notebook.title}</h2>
            <p className="truncate text-xs text-ink-3">
              {sealed ? "Locked" : `${plural(notebook.sections.length, "section")}, ${plural(pageCount(notebook), "page")}`}
            </p>
          </div>
          <Menu
            label={`Actions for ${notebook.title}`}
            items={menu}
            trigger={
              <IconButton
                label="More"
                size="sm"
                className="opacity-0 group-hover/tile:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100 pointer-coarse:opacity-70"
              >
                <Ellipsis />
              </IconButton>
            }
          />
        </div>
      </li>
    </RightClick>
  );
}

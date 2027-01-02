"use client";

import clsx from "clsx";
import { ChevronRight, Ellipsis, Lock, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button, IconButton } from "@/components/ui/Button";
import { Link } from "@/components/ui/Link";
import { Menu, RightClick } from "@/components/ui/Menu";
import { Grip, Sortable } from "@/components/ui/Sortable";
import { Empty } from "@/components/ui/States";
import { Heading, Screen } from "@/features/shell/Screen";
import { errorText, reorderPages, reorderSections } from "@/lib/api";
import { ago, pageTitle } from "@/lib/dates";
import { keys, queryClient } from "@/lib/query";
import { useItemKeys } from "@/lib/itemKeys";
import { pagePath } from "@/lib/routes";
import type { Notebook as NotebookData, Section } from "@/lib/types";
import { useUnlock } from "@/stores/unlock";
import {
  newPage,
  newSection,
  pageCount,
  pageMenu,
  plural,
  sectionMenu,
  sectionSealed,
  trashPage,
  trashSection,
  unlockWith,
} from "./actions";
import { library, NotebookActions, NotebookGate } from "./NotebookGate";

const saveOrder = (save: Promise<unknown>) =>
  save
    .then(() => queryClient.invalidateQueries({ queryKey: keys.notebooks }))
    .catch((err) => {
      toast.error(errorText(err, "The new order wasn't saved."));
      throw err;
    });

export default function Notebook() {
  return <NotebookGate>{(notebook) => <Sections notebook={notebook} />}</NotebookGate>;
}

function Sections({ notebook }: { notebook: NotebookData }) {
  useItemKeys({
    delete: (id) => {
      for (const section of notebook.sections) {
        if (section.id === id) return void trashSection(section);
        const page = section.pages.find((p) => p.id === id);
        if (page) return void trashPage(page, section);
      }
    },
  });
  return (
    <Screen title={notebook.title} crumbs={library} quiet width="narrow" actions={<NotebookActions notebook={notebook} />}>
      <Heading
        sub={`${plural(notebook.sections.length, "section")}, ${plural(pageCount(notebook), "page")}`}
        aside={
          <>
            <Button icon={<Plus size={16} />} onClick={() => void newSection(notebook)}>
              New section
            </Button>
          </>
        }
      >
        {notebook.title}
      </Heading>
      {notebook.sections.length === 0 ? (
        <Empty
          title="Start with a section"
          action={
            <Button variant="primary" onClick={() => void newSection(notebook)}>
              New section
            </Button>
          }
        >
          Sections keep related pages together, like dividers in a binder.
        </Empty>
      ) : (
        <Sortable
          label="Sections"
          name={(s) => s.title}
          items={notebook.sections}
          onReorder={(ids) => saveOrder(reorderSections(notebook.id, ids))}
          className="space-y-3"
        >
          {(section) => <SectionBlock section={section} />}
        </Sortable>
      )}
    </Screen>
  );
}

function SectionBlock({ section }: { section: Section }) {
  const passwords = useUnlock((s) => s.passwords);
  const sealed = sectionSealed(section, passwords);
  const [folded, setFolded] = useState(false);
  const open = !folded && !sealed;
  const menu = sectionMenu(section, passwords);

  return (
    <section aria-label={section.title} className="rounded-card">
      <RightClick items={menu}>
        <header data-aim className="group/item -mx-2.5 flex items-center gap-1 rounded-[12px] pr-2 transition-colors hover:bg-well">
          <Grip label={section.title} className="-ml-3 max-sm:hidden" />
          <button
            type="button"
            aria-expanded={open}
            data-item={section.id}
            onClick={() => {
              if (sealed) void unlockWith("sections", section);
              else setFolded(!folded);
            }}
            className="flex h-12 min-w-0 flex-1 items-center gap-2.5 rounded-[12px] text-left max-sm:pl-2.5"
          >
            <h2 className="truncate text-[1.0625rem]">{section.title}</h2>
            {section.isLocked && <Lock size={13} className="shrink-0 text-ink-3" aria-label={sealed ? "Locked" : "Open for now"} />}
            <span className="text-[0.8125rem] tabular text-ink-3">{section.pages.length || ""}</span>
            {!sealed && (
              <ChevronRight
                size={14}
                className={clsx("text-ink-3 opacity-0 transition-[rotate,opacity] group-hover/item:opacity-100", open && "rotate-90", folded && "opacity-100")}
              />
            )}
          </button>
          <IconButton
            label={`New page in ${section.title}`}
            size="sm"
            onClick={() => void newPage(section)}
          >
            <Plus />
          </IconButton>
          <Menu
            label={`Actions for ${section.title}`}
            items={menu}
            trigger={
              <IconButton label="More" size="sm">
                <Ellipsis />
              </IconButton>
            }
          />
        </header>
      </RightClick>

      {sealed && (
        <button
          type="button"
          onClick={() => void unlockWith("sections", section)}
          className="mb-2 flex w-full items-center gap-3 rounded-card bg-well px-4 py-4 text-left text-sm text-ink-2 shadow-[inset_0_1px_3px_rgb(0_0_0/0.08)] transition-colors hover:text-ink"
        >
          <Lock size={15} className="text-ink-3" />
          <span className="flex-1">{section.pages.length ? `${plural(section.pages.length, "page")}, locked` : "Locked"}</span>
          <span className="font-medium text-ink">Open</span>
        </button>
      )}
      {open && (
        <div className="pb-3">
          {section.pages.length > 0 ? (
            <Sortable
              label={`Pages in ${section.title}`}
              name={(p) => p.title}
              items={section.pages}
              onReorder={(ids) => saveOrder(reorderPages(section.id, ids))}
            >
              {(page) => (
                <RightClick items={pageMenu(page, section)}>
                  <div className="group/item -mx-2.5 flex items-center gap-1 rounded-[12px] pr-2 transition-colors hover:bg-well">
                    <Grip label={page.title} className="-ml-3 max-sm:hidden" />
                    <Link
                      href={pagePath({ id: page.id, sectionId: section.id, notebookId: section.notebookId })}
                      data-item={page.id}
                      className="flex h-11 min-w-0 flex-1 items-center gap-3 rounded-[12px] max-sm:pl-2.5"
                    >
                      <span aria-hidden className="size-1.5 shrink-0 rounded-[2px] bg-ink-3/40 transition-colors group-hover/item:bg-accent" />
                      <span className="min-w-0 flex-1 truncate text-[0.9375rem]">{pageTitle(page.title)}</span>
                      <span className="shrink-0 text-xs tabular text-ink-3">{ago(page.updatedAt)}</span>
                    </Link>
                    <Menu
                      label={`Actions for ${page.title}`}
                      items={pageMenu(page, section)}
                      trigger={
                        <IconButton
                          label="More"
                          size="sm"
                          className="opacity-0 group-hover/item:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100 pointer-coarse:opacity-60"
                        >
                          <Ellipsis />
                        </IconButton>
                      }
                    />
                  </div>
                </RightClick>
              )}
            </Sortable>
          ) : (
            <button
              type="button"
              onClick={() => void newPage(section)}
              className="flex h-11 items-center gap-2.5 text-sm text-ink-3 transition-colors hover:text-ink"
            >
              <Plus size={15} /> Write the first page
            </button>
          )}
        </div>
      )}
    </section>
  );
}

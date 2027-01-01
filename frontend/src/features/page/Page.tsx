"use client";

import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import {
  Ellipsis,
  FileDown,
  FileText,
  KeyRound,
  Lock,
  Maximize2,
  MonitorSmartphone,
  PenLine,
  Plus,
  Printer,
  X,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { toast } from "sonner";
import type { Awareness } from "y-protocols/awareness";
import { Button, IconButton } from "@/components/ui/Button";
import { Link } from "@/components/ui/Link";
import { Loading } from "@/components/ui/Mark";
import { Menu, type MenuEntry } from "@/components/ui/Menu";
import { Empty, Failed } from "@/components/ui/States";
import {
  lockItem,
  notebookSealed,
  pageMenu,
  refreshLibrary,
  retitle,
  seal,
  sectionSealed,
  unlockForGood,
  UNTITLED,
  useFreshPage,
  useNotebooks,
} from "@/features/library/actions";
import { Sealed } from "@/features/library/Sealed";
import { Screen } from "@/features/shell/Screen";
import { addTag, ApiError, errorText, fetchBacklinks, fetchOutlinks, removeTag, renamePage } from "@/lib/api";
import { ago, pageTitle } from "@/lib/dates";
import { downloadText, printHtml } from "@/lib/download";
import { freshPage, keepDraft } from "@/lib/drafts";
import { onFlush } from "@/lib/flush";
import { useNow } from "@/lib/hooks";
import { comboKeys, useKeybinds } from "@/lib/keybinds";
import { go, useRoute } from "@/lib/nav";
import { part } from "@/lib/part";
import { keys, queryClient } from "@/lib/query";
import { notebookPath, pagePath } from "@/lib/routes";
import type { LinkedPage, Notebook, Page, Section, Tag } from "@/lib/types";
import { useUi } from "@/stores/ui";
import { useSectionPassword, useUnlock } from "@/stores/unlock";
import type { OpenEditor } from "./Editor";
import type { SaveState } from "./save";

const loadEditor = () => import("./Editor");
const Editor = part(loadEditor, <Loading />);
// The largest part of the app: fetch it along with this screen, not after it.
if (typeof window !== "undefined") void loadEditor();

const placesOf = (notebooks?: Notebook[]) =>
  (notebooks ?? []).flatMap((notebook) => notebook.sections.map((section) => ({ notebook, section })));

export default function PageScreen() {
  const { notebookId = "", sectionId = "", pageId = "" } = useRoute();
  const { data: notebooks } = useNotebooks();
  const passwords = useUnlock((s) => s.passwords);

  // The address may be older than the page's last move.
  const places = placesOf(notebooks);
  const place =
    places.find(({ section }) => section.pages.some((p) => p.id === pageId)) ??
    places.find(({ section }) => section.id === sectionId);
  const password = useSectionPassword(place?.section);
  const { data, error, refetch } = useQuery({
    queryKey: keys.page(pageId, password),
    queryFn: () => freshPage(pageId, password),
    placeholderData: (previous?: Page) => (previous?.id === pageId ? previous : undefined),
  });

  // A refusal (deleted, locked, wrong password) beats the copy we still have.
  const status = error instanceof ApiError ? error.status : 0;
  const page = status >= 400 && status < 500 ? undefined : data;
  useEffect(() => {
    if (status === 423) refreshLibrary();
  }, [status]);

  const at = page?.section;
  useEffect(() => {
    if (!at || (at.id === sectionId && at.notebookId === notebookId)) return;
    go(pagePath({ id: pageId, sectionId: at.id, notebookId: at.notebookId }), { replace: true });
  }, [at, pageId, sectionId, notebookId]);

  const crumbs = place
    ? [
        { label: place.notebook.title, href: notebookPath(place.notebook.id) },
        { label: place.section.title, href: notebookPath(place.notebook.id) },
      ]
    : [{ label: "Notebooks", href: "/notebooks" }];

  if (place) {
    const { notebook, section } = place;
    const sealed = notebookSealed(notebook, passwords)
      ? { kind: "notebooks" as const, item: notebook, note: undefined }
      : sectionSealed(section, passwords) || status === 401 || status === 422
        ? {
            kind: "sections" as const,
            item: section,
            note:
              status === 401 || status === 422
                ? "This section has its own password, set before its notebook was locked."
                : undefined,
          }
        : null;
    if (sealed) {
      return (
        <Screen title="Locked page" crumbs={crumbs} quiet width="narrow">
          <Sealed {...sealed} />
        </Screen>
      );
    }
  }
  if (!page) {
    return (
      <Screen title="Page" crumbs={crumbs} quiet width="narrow">
        {status === 404 ? (
          <Empty
            title="This page isn’t here any more"
            action={
              <>
                <Button onClick={() => go("/recycle-bin")}>Look in the recycle bin</Button>
                <Button variant="ghost" onClick={() => go("/notebooks")}>
                  All notebooks
                </Button>
              </>
            }
          >
            It may have been deleted, or belongs to another account.
          </Empty>
        ) : error && status !== 423 ? (
          <Failed what="this page" error={error} retry={() => void refetch()} />
        ) : (
          <Loading />
        )}
      </Screen>
    );
  }
  return <OpenPage key={page.id} page={page} password={password} place={place} crumbs={crumbs} />;
}

function OpenPage({
  page,
  password,
  place,
  crumbs,
}: {
  page: Page;
  password?: string;
  place?: { notebook: Notebook; section: Section };
  crumbs: { label: string; href: string }[];
}) {
  const focusMode = useUi((s) => s.focusMode);
  const [state, setState] = useState<SaveState>({ kind: "saved" });
  const [open, setOpen] = useState<OpenEditor | null>(null);
  const title = place?.section.pages.find((p) => p.id === page.id)?.title ?? page.title;
  const name = pageTitle(title);

  return (
    <Screen
      title={name}
      crumbs={crumbs}
      quiet
      width="page"
      actions={
        <>
          {open && <Presence awareness={open.awareness} />}
          <SaveStatus state={state} locked={page.section.isLocked} />
          <PageActions page={page} title={title} place={place} open={open} />
        </>
      }
    >
      {name === title ? (
        <Title page={page} title={title} password={password} onDone={() => focusStart(open)} />
      ) : (
        // A journal page is found by its date, so the date isn't edited here.
        <h1 className={titleClass}>{name}</h1>
      )}
      <div className={clsx("mt-3 mb-8 transition-opacity duration-300", focusMode && "pointer-events-none opacity-0")}>
        <Details page={page} password={password} />
      </div>
      <Editor page={page} password={password} onState={setState} onEditor={setOpen} />
      {!focusMode && <Links pageId={page.id} />}
    </Screen>
  );
}

const titleClass = "text-[1.875rem] leading-[1.2] font-medium tracking-[-0.035em] sm:text-[2.375rem] lg:mt-6";

function focusStart(open: OpenEditor | null) {
  if (!open) return;
  open.editor.setTextCursorPosition(open.editor.document[0], "start");
  open.editor.focus();
}

function Title({ page, title, password, onDone }: { page: Page; title: string; password?: string; onDone: () => void }) {
  /** What is being typed, until it is saved and comes back as `title`. */
  const [typed, setTyped] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const text = typed ?? (title === UNTITLED ? "" : title);

  const save = useRef(async () => {});
  const saved = useRef(title);
  useEffect(() => {
    if (typed === null) saved.current = title;
    save.current = async () => {
      const next = typed?.trim() || UNTITLED;
      if (typed === null || next === saved.current) return;
      const before = saved.current;
      saved.current = next;
      retitle(page.id, next);
      try {
        await renamePage(page.id, next);
        refreshLibrary();
      } catch (err) {
        if (err instanceof ApiError && !err.offline && err.status < 500) {
          saved.current = before;
          retitle(page.id, before);
          toast.error("Couldn’t rename the page", { description: errorText(err) });
        } else {
          keepDraft({
            kind: "page",
            id: page.id,
            title: next,
            sectionId: page.section.id,
            base: page.updatedAt,
            rename: next,
            password,
          });
        }
      }
    };
  });
  useEffect(() => {
    if (typed === null) return;
    const timer = setTimeout(() => void save.current(), 700);
    return () => clearTimeout(timer);
  }, [typed]);
  useEffect(() => {
    const flush = () => save.current();
    const onHide = () => document.hidden && void flush();
    const off = onFlush(flush);
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      off();
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onHide);
      void flush();
    };
  }, []);

  // A page that was just made starts with its name.
  useEffect(() => {
    if (useFreshPage.getState().id !== page.id) return;
    useFreshPage.setState({ id: null });
    field.current?.focus();
  }, [page.id]);

  // Long titles wrap instead of scrolling sideways.
  useLayoutEffect(() => {
    const el = field.current!;
    const fit = () => {
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el.parentElement!);
    return () => observer.disconnect();
  }, [text]);

  return (
    <textarea
      ref={field}
      rows={1}
      maxLength={300}
      value={text}
      placeholder={UNTITLED}
      aria-label="Page title"
      data-title
      enterKeyHint="next"
      onChange={(e) => setTyped(e.target.value.replace(/\s*\n\s*/g, " "))}
      onBlur={() => {
        void save.current();
        setTyped(null);
      }}
      onKeyDown={(e) => {
        const atEnd = e.currentTarget.selectionStart === text.length;
        if (e.nativeEvent.isComposing || (e.key !== "Enter" && !(e.key === "ArrowDown" && atEnd))) return;
        e.preventDefault();
        onDone();
      }}
      className={clsx(
        titleClass,
        "block w-full resize-none overflow-hidden bg-transparent outline-none placeholder:text-ink-3/60",
      )}
    />
  );
}

function Details({ page, password }: { page: Page; password?: string }) {
  useNow();
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[0.8125rem] text-ink-3 print:hidden">
      <span>Edited {ago(page.updatedAt)}</span>
      {page.section.isLocked && (
        <span className="flex items-center gap-1.5">
          <Lock size={13} /> Encrypted
        </span>
      )}
      <Tags page={page} password={password} />
    </div>
  );
}

function Tags({ page, password }: { page: Page; password?: string }) {
  const [adding, setAdding] = useState(false);
  const change = (next: (tags: Tag[]) => Tag[]) =>
    queryClient.setQueryData<Page>(keys.page(page.id, password), (p) => p && { ...p, tags: next(p.tags) });

  async function add(name: string) {
    if (!name || page.tags.some((t) => t.name.toLowerCase() === name.toLowerCase())) return;
    try {
      const tag = await addTag(page.id, name);
      change((tags) => [...tags.filter((t) => t.id !== tag.id), tag]);
    } catch (err) {
      toast.error(errorText(err));
    }
  }
  async function remove(tag: Tag) {
    change((tags) => tags.filter((t) => t.id !== tag.id));
    try {
      await removeTag(page.id, tag.id);
    } catch (err) {
      change((tags) => [...tags, tag]);
      toast.error(errorText(err));
    }
  }

  return (
    <ul aria-label="Tags" className="flex flex-wrap items-center gap-1.5">
      {page.tags.map((tag) => (
        <li key={tag.id} className="group flex h-6.5 items-center rounded-lg bg-well pr-1 pl-2 text-ink-2 pointer-coarse:h-9">
          <button
            type="button"
            onClick={() => useUi.getState().set({ searchOpen: true, searchFor: tag.name })}
            title={`Find “${tag.name}”`}
            className="hover:text-ink"
          >
            {tag.name}
          </button>
          <button
            type="button"
            aria-label={`Remove the tag ${tag.name}`}
            onClick={() => void remove(tag)}
            className="ml-0.5 grid size-5 place-items-center rounded-md text-ink-3 hover:bg-well-strong hover:text-ink pointer-coarse:size-8"
          >
            <X size={12} />
          </button>
        </li>
      ))}
      <li>
        {adding ? (
          <input
            autoFocus
            maxLength={50}
            aria-label="New tag"
            placeholder="Tag name"
            onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
              if (e.key === "Escape") {
                e.preventDefault();
                setAdding(false);
              }
              if ((e.key !== "Enter" && e.key !== ",") || e.nativeEvent.isComposing) return;
              e.preventDefault();
              void add(e.currentTarget.value.trim());
              e.currentTarget.value = "";
            }}
            onBlur={(e) => {
              void add(e.currentTarget.value.trim());
              setAdding(false);
            }}
            className="h-6.5 w-28 rounded-lg bg-well px-2 text-ink outline-none pointer-coarse:h-9"
          />
        ) : (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="flex h-6.5 items-center gap-1 rounded-lg px-1.5 transition-colors hover:bg-well hover:text-ink pointer-coarse:h-9"
          >
            <Plus size={13} /> {page.tags.length ? "Tag" : "Add a tag"}
          </button>
        )}
      </li>
    </ul>
  );
}

const STATUS = { saved: "Saved", saving: "Saving…", kept: "Kept on this device", failed: "Not saved" };

function SaveStatus({ state, locked }: { state: SaveState; locked: boolean }) {
  const calm = state.kind === "saved" || state.kind === "saving";
  const text = state.kind === "kept" && locked ? "Offline. Keep Hollow open" : STATUS[state.kind];
  const why =
    state.kind === "failed"
      ? state.message
      : state.kind === "kept"
        ? "Hollow can't reach the server. Your edits are sent when it is back."
        : undefined;
  return (
    <span
      role="status"
      title={why}
      className={clsx(
        "mr-1.5 flex items-center gap-2 text-[0.8125rem] whitespace-nowrap",
        state.kind === "failed" ? "text-danger" : "text-ink-3",
      )}
    >
      <span
        aria-hidden
        className={clsx(
          "size-1.5 rounded-[2px] transition-colors duration-300",
          state.kind === "saved" && "bg-accent",
          state.kind === "saving" && "animate-core bg-ink-3",
          state.kind === "kept" && "bg-(--focus-swift)",
          state.kind === "failed" && "bg-danger",
        )}
      />
      <span className={clsx(calm && "max-sm:sr-only")}>{text}</span>
    </span>
  );
}

/** Where else this page is open right now. */
function Presence({ awareness }: { awareness: Awareness }) {
  const [others, setOthers] = useState<string[]>([]);
  useEffect(() => {
    const read = () => {
      const names = [...awareness.getStates()].flatMap(([id, s]) =>
        id === awareness.clientID || !s.user ? [] : [s.user.name as string],
      );
      setOthers((before) => (before.join() === names.join() ? before : names));
    };
    read();
    awareness.on("change", read);
    return () => awareness.off("change", read);
  }, [awareness]);
  if (!others.length) return null;
  const where = others.length === 1 ? others[0] : `${others.length} other places`;
  return (
    <span
      title={`Also open in ${others.join(", ")}`}
      className="mr-3 flex animate-fade items-center gap-1.5 text-[0.8125rem] text-ink-3"
    >
      <MonitorSmartphone size={14} className="text-accent-ink" aria-hidden />
      <span className="sr-only">Also open in </span>
      <span className="max-md:sr-only">{where}</span>
    </span>
  );
}

function PageActions({
  page,
  title,
  place,
  open,
}: {
  page: Page;
  title: string;
  place?: { notebook: Notebook; section: Section };
  open: OpenEditor | null;
}) {
  const { focusMode, set } = useUi();
  const focusKey = useKeybinds((s) => s.binds.focus);
  const name = pageTitle(title);

  const lockEntries = (notebook: Notebook, section: Section): MenuEntry[] => {
    if (!section.isLocked)
      return [{ label: "Lock this section…", icon: <Lock />, onSelect: () => void lockItem("sections", section) }];
    if (notebook.isLocked) return [{ label: "Seal the notebook", icon: <Lock />, onSelect: () => void seal(notebook) }];
    return [
      { label: "Seal this section", icon: <Lock />, onSelect: () => void seal(section) },
      { label: "Remove its password…", icon: <KeyRound />, onSelect: () => void unlockForGood("sections", section) },
    ];
  };
  const items: MenuEntry[] = [
    {
      label: "Focus mode",
      icon: <Maximize2 />,
      hint: comboKeys(focusKey).join(" "),
      onSelect: () => set({ focusMode: true }),
    },
    { label: "Insert a drawing", icon: <PenLine />, disabled: !open, onSelect: () => open?.draw() },
    "line",
    {
      label: "Download as Markdown",
      icon: <FileDown />,
      disabled: !open,
      onSelect: () =>
        open &&
        void downloadText(name, "md", `# ${name}\n\n${open.editor.blocksToMarkdownLossy(open.editor.document)}`, "text/markdown"),
    },
    {
      label: "Print or save as PDF",
      icon: <Printer />,
      disabled: !open,
      onSelect: () => open && void printHtml(name, open.editor.blocksToHTMLLossy(open.editor.document)),
    },
    "line",
    ...(place ? lockEntries(place.notebook, place.section) : []),
    ...(place ? pageMenu({ id: page.id, title, updatedAt: page.updatedAt }, place.section) : []),
  ];

  return (
    <>
      {!focusMode && (
        <IconButton label="Focus mode" onClick={() => set({ focusMode: true })} className="max-sm:hidden">
          <Maximize2 />
        </IconButton>
      )}
      <Menu
        label="Page options"
        trigger={
          <IconButton label="Page options">
            <Ellipsis />
          </IconButton>
        }
        items={items}
      />
    </>
  );
}

function Links({ pageId }: { pageId: string }) {
  const { data: from = [] } = useQuery({ queryKey: keys.backlinks(pageId), queryFn: () => fetchBacklinks(pageId) });
  const { data: to = [] } = useQuery({ queryKey: keys.outlinks(pageId), queryFn: () => fetchOutlinks(pageId) });
  const { data: notebooks } = useNotebooks();
  const passwords = useUnlock((s) => s.passwords);

  const places = placesOf(notebooks);
  const visible = (list: LinkedPage[]) =>
    list.flatMap((p) => {
      const place = places.find(({ section }) => section.id === p.sectionId);
      return place && !sectionSealed(place.section, passwords) ? [{ ...p, place }] : [];
    });
  const groups = [
    { label: "Linked from", pages: visible(from) },
    { label: "Links to", pages: visible(to) },
  ].filter((g) => g.pages.length);
  if (!groups.length) return null;

  return (
    <div className="mt-16 grid gap-8 border-t border-line pt-6 sm:grid-cols-2">
      {groups.map(({ label, pages }) => (
        <section key={label} aria-label={label}>
          <h2 className="mb-1.5 text-[0.8125rem] text-ink-3">{label}</h2>
          <ul>
            {pages.map((p) => (
              <li key={p.id}>
                <Link
                  href={pagePath(p)}
                  className="-mx-2.5 flex items-center gap-2.5 rounded-control px-2.5 py-1.5 text-sm transition-colors hover:bg-well pointer-coarse:py-3"
                >
                  <FileText size={15} className="shrink-0 text-ink-3" />
                  <span className="truncate">{pageTitle(p.title)}</span>
                  <span className="ml-auto shrink-0 text-xs text-ink-3">{p.place.section.title}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

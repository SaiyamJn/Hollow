"use client";

import { filterSuggestionItems } from "@blocknote/core";
import { SuggestionMenu } from "@blocknote/core/extensions";
import { withCollaboration } from "@blocknote/core/yjs";
import { BlockNoteView } from "@blocknote/mantine";
import "@blocknote/mantine/style.css";
import {
  getDefaultReactSlashMenuItems,
  SuggestionMenuController,
  useCreateBlockNote,
  type DefaultReactSuggestionItem,
} from "@blocknote/react";
import { FilePlus2, FileText, Link2, PenLine } from "lucide-react";
import { onlineManager } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { Awareness } from "y-protocols/awareness";
import { Loading } from "@/components/ui/Mark";
import { Failed } from "@/components/ui/States";
import { refreshLibrary, sectionSealed } from "@/features/library/actions";
import { ApiError, createPage, errorText, uploadFile } from "@/lib/api";
import { pageTitle } from "@/lib/dates";
import { device } from "@/lib/device";
import { freshPage, holdDraft, sendDraft } from "@/lib/drafts";
import { onFlush } from "@/lib/flush";
import { matches } from "@/lib/match";
import { go } from "@/lib/nav";
import { keys, queryClient } from "@/lib/query";
import { pagePath } from "@/lib/routes";
import { API_BASE } from "@/lib/server";
import { useTheme } from "@/lib/theme";
import type { Notebook, Page } from "@/lib/types";
import { useUnlock } from "@/stores/unlock";
import { fillDoc, fragmentOf, readContent, schema, type HollowEditor } from "./content";
import { startDrawing } from "./Drawing";
import "./editor.css";
import { openLive, REMOTE, type Live } from "./live";
import { loadPosition, readCaret, restoreCaret, savePosition, scrollerOf, settleAt, type Caret } from "./position";
import { createSaver, type SaveState } from "./save";
import { TEMPLATES } from "./templates";

export interface OpenEditor {
  editor: HollowEditor;
  awareness: Awareness;
  /** Add a drawing where the caret is, with its tools out. */
  draw: () => void;
}

interface Props {
  page: Page;
  password?: string;
  onState: (state: SaveState) => void;
  /** The editor once it can be used, null when it is gone. */
  onEditor?: (open: OpenEditor | null) => void;
  /** Follow a link to another page. */
  onLink?: (path: string) => void;
}

/** What a mounted surface does when the shared document tells it something. */
interface Surface {
  replace: (content: string) => void;
  caughtUp: () => void;
  lost: () => void;
  outdated: () => void;
  freeze: () => void;
}

/** Opens a page's document, and opens it again whenever it can't be continued. */
export default function Editor(props: Props) {
  const [round, setRound] = useState(0);
  const caret = useRef<Caret | null>(null);
  useEffect(() => holdDraft(props.page.id), [props.page.id]);
  return (
    <Session
      key={`${props.page.id} ${props.password ?? ""} ${round}`}
      {...props}
      caret={caret}
      again={() => setRound((n) => n + 1)}
    />
  );
}

interface SessionProps extends Props {
  caret: React.RefObject<Caret | null>;
  again: () => void;
}

function Session(props: SessionProps) {
  const { page, password, again } = props;
  const [live, setLive] = useState<Live | null>(null);
  const [error, setError] = useState<unknown>(null);
  const surface = useRef<Surface | null>(null);
  const base = useRef(page.updatedAt);

  useEffect(() => {
    let over = false;
    let opened: Live | undefined;

    async function fill(doc: Live["doc"]) {
      const saved = await freshPage(page.id, password).catch((err) => {
        const cached = queryClient.getQueryData<Page>(keys.page(page.id, password));
        if (cached && err instanceof ApiError && (err.offline || err.status >= 500)) return cached;
        throw err;
      });
      if (over) return;
      base.current = saved.updatedAt;
      fillDoc(doc, saved.content);
    }

    (async () => {
      // What an earlier, offline visit left behind goes first.
      if (onlineManager.isOnline()) await sendDraft(page.id).catch(() => undefined);
      if (over) return;
      opened = openLive(page.id, password, {
        fill,
        replace: (content) => surface.current?.replace(content),
        caughtUp: () => surface.current?.caughtUp(),
        lost: () => surface.current?.lost(),
        outdated: () => surface.current?.outdated(),
        closed: () => {
          surface.current?.freeze();
          // When we did this ourselves, the new password is about to arrive and opens the page again.
          setTimeout(async () => {
            if (over) return;
            await queryClient.invalidateQueries({ queryKey: ["page", page.id] });
            if (!over) again();
          }, 400);
        },
      });
      await opened.ready;
      if (!over) setLive(opened);
    })().catch((err) => !over && setError(err));

    return () => {
      over = true;
      opened?.close();
    };
    // A session is opened once: its key changes when anything here does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (error) return <Failed what="this page" error={error} retry={again} />;
  if (!live) return <Loading />;
  return <Writing {...props} live={live} base={base.current} surface={surface} />;
}

/** Files are stored with the address they were uploaded through. Load them through ours. */
const fileHere = async (url: string) => {
  const at = url.search(/\/pages\/uploads\/[\w-]+\?pageId=/);
  return at < 0 ? url : new URL(API_BASE + url.slice(at), location.origin).href;
};

const CURSORS = ["#0cb879", "#0284c7", "#8b5cf6", "#f43f5e", "#d97706", "#db2777"];
const cursorColor = (id: string) => CURSORS[[...id].reduce((sum, c) => sum + c.charCodeAt(0), 0) % CURSORS.length];

function Writing({
  page,
  password,
  live,
  base,
  surface,
  caret,
  again,
  onState,
  onEditor,
  onLink = go,
}: SessionProps & { live: Live; base: string; surface: React.RefObject<Surface | null> }) {
  const dark = useTheme((s) => s.dark);
  const root = useRef<HTMLDivElement>(null);
  const followLink = useRef(onLink);
  useEffect(() => void (followLink.current = onLink));

  const editor: HollowEditor = useCreateBlockNote(
    withCollaboration({
      schema,
      collaboration: {
        fragment: fragmentOf(live.doc),
        provider: { awareness: live.awareness },
        user: { name: device().deviceName, color: cursorColor(device().deviceId) },
      },
      placeholders: {
        default: "Write, or press / for more",
        emptyDocument: "Start writing, or press / for headings, lists and files",
      },
      resolveFileUrl: fileHere,
      uploadFile: async (file: File) => {
        try {
          return await uploadFile(page.id, file, password);
        } catch (err) {
          toast.error(`Couldn’t add “${file.name}”`, { description: errorText(err) });
          throw err;
        }
      },
      links: {
        onClick: (event: MouseEvent) => {
          const link = (event.target as HTMLElement).closest("a");
          if (!link) return false;
          const url = new URL(link.href, location.origin);
          const inside = url.pathname.startsWith("/notebooks/") && url.origin === location.origin;
          if (inside && !event.ctrlKey && !event.metaKey && !event.shiftKey) followLink.current(url.pathname);
          else window.open(url.href, "_blank", "noopener,noreferrer");
          return true;
        },
      },
      _tiptapOptions: {
        editorProps: {
          // Keep some air around the line being written.
          scrollMargin: { top: 96, bottom: 180, left: 0, right: 0 },
          scrollThreshold: { top: 72, bottom: 120, left: 0, right: 0 },
          attributes: { "aria-label": "Page content" },
        },
      },
    }),
    []
  );

  const [saver] = useState(() =>
    createSaver({
      page,
      base,
      password,
      live,
      read: () => JSON.stringify(editor.document),
      onState,
      onConflict: () => surface.current?.outdated(),
    })
  );

  // Before anything unmounts: this is the last moment the text can be read.
  useLayoutEffect(() => {
    saver.enter();
    onEditor?.({ editor, awareness: live.awareness, draw: () => insertDrawing(editor) });
    return () => {
      saver.leave();
      onEditor?.(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let handingOver = false;
    surface.current = {
      replace: (content) => editor.replaceBlocks(editor.document, readContent(content)),
      caughtUp: () => {
        void saver.save();
        onState({ kind: "saved" });
      },
      lost: () => onState({ kind: "kept" }),
      freeze: () => (editor.isEditable = false),
      outdated: () => {
        if (handingOver) return;
        handingOver = true;
        saver
          .handOver()
          .then(() => {
            caret.current = root.current && readCaret(editor, scrollerOf(root.current));
            void queryClient.invalidateQueries({ queryKey: ["page", page.id] });
            again();
          })
          // Offline again: this starts over with the next connection.
          .catch(() => (handingOver = false));
      },
    };
    onState({ kind: live.state === "alone" ? "kept" : "saved" });

    const onUpdate = (_: Uint8Array, origin: unknown) => origin !== REMOTE && saver.touch();
    const onHide = () => document.visibilityState === "hidden" && void saver.save();
    const onClose = () => saver.leave(true);
    live.doc.on("update", onUpdate);
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onClose);
    window.addEventListener("online", saver.save);
    const offFlush = onFlush(saver.save);
    return () => {
      surface.current = null;
      live.doc.off("update", onUpdate);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onClose);
      window.removeEventListener("online", saver.save);
      offFlush();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Open where the person left off.
  useEffect(() => {
    const el = root.current!;
    const scroller = scrollerOf(el);
    const saved = loadPosition(page.id);
    let stop = () => {};
    if (caret.current) {
      restoreCaret(editor, caret.current);
      stop = settleAt(scroller, el, caret.current.scrollTop);
      caret.current = null;
    } else if (saved) {
      // On touch screens a caret would bring up the keyboard.
      if (matchMedia("(pointer: fine)").matches && saved.blockId && editor.getBlock(saved.blockId)) {
        editor.setTextCursorPosition(saved.blockId, saved.placement ?? "end");
      }
      stop = settleAt(scroller, el, saved.scrollTop);
    } else scroller.scrollTop = 0;

    const remember = () => {
      const at = readCaret(editor, scroller);
      savePosition(page.id, { scrollTop: scroller.scrollTop, blockId: at?.blockId, placement: "end" });
    };
    let timer: ReturnType<typeof setTimeout>;
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(remember, 300);
    };
    const target = scroller === document.scrollingElement ? window : scroller;
    target.addEventListener("scroll", soon, { passive: true });
    const offSelection = editor.onSelectionChange(soon);
    return () => {
      stop();
      clearTimeout(timer);
      target.removeEventListener("scroll", soon);
      offSelection();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div ref={root} className="page-body animate-fade">
      <BlockNoteView editor={editor} theme={dark ? "dark" : "light"} slashMenu={false}>
        <SuggestionMenuController triggerCharacter="/" getItems={async (query) => filterSuggestionItems(slashItems(editor), query)} />
        <SuggestionMenuController triggerCharacter="[[" getItems={async (query) => linkItems(editor, page, query)} />
      </BlockNoteView>
      <Templates editor={editor} />
    </div>
  );
}

function insertDrawing(editor: HollowEditor) {
  const { block } = editor.getTextCursorPosition();
  const emptyLine = Array.isArray(block.content) && block.content.length === 0;
  const [drawing] = editor.insertBlocks([{ type: "annotation" }], block, "after");
  // Writing continues below it. Otherwise the drawing itself would be selected.
  const below = editor.getNextBlock(drawing) ?? editor.insertBlocks([{ type: "paragraph" }], drawing, "after")[0];
  editor.setTextCursorPosition(below, "start");
  if (emptyLine) editor.removeBlocks([block]);
  startDrawing(drawing.id);
}

function slashItems(editor: HollowEditor): DefaultReactSuggestionItem[] {
  const items = getDefaultReactSlashMenuItems(editor);
  const media = items.findLastIndex((item) => item.group === "Media") + 1;
  items.splice(media, 0, {
    title: "Drawing",
    subtext: "Sketch or write by hand",
    aliases: ["annotation", "draw", "sketch", "pen", "handwriting", "canvas"],
    group: "Media",
    icon: <PenLine size={18} />,
    onItemClick: () => insertDrawing(editor),
  });
  items.push({
    title: "Link to a page",
    subtext: "Or type [[ and its name",
    aliases: ["page", "wiki", "mention", "connect"],
    group: items.at(-1)?.group,
    icon: <Link2 size={18} />,
    onItemClick: () => editor.getExtension(SuggestionMenu)?.openSuggestionMenu("[["),
  });
  return items;
}

/** Pages to link to, those in the same notebook first, and a way to make a new one. */
function linkItems(editor: HollowEditor, page: Page, query: string): DefaultReactSuggestionItem[] {
  const { passwords } = useUnlock.getState();
  const notebooks = queryClient.getQueryData<Notebook[]>(keys.notebooks) ?? [];
  const here = page.section.notebookId;
  const link = (to: { id: string; title: string; sectionId: string; notebookId: string }) =>
    editor.insertInlineContent([{ type: "link", href: pagePath(to), content: `[[${to.title}]]` }, " "]);

  const name = query.trim();
  const found = [...notebooks]
    .sort((a, b) => Number(b.id === here) - Number(a.id === here))
    .flatMap((nb) => nb.sections.filter((s) => !sectionSealed(s, passwords)).flatMap((s) => s.pages.map((p) => ({ nb, s, p }))))
    .filter(({ p }) => p.id !== page.id && matches(`${p.title} ${pageTitle(p.title)}`, name));
  const items: DefaultReactSuggestionItem[] = found.slice(0, 7).map(({ nb, s, p }) => ({
    title: pageTitle(p.title),
    subtext: nb.id === here ? s.title : `${nb.title} / ${s.title}`,
    icon: <FileText size={18} />,
    onItemClick: () => link({ id: p.id, title: p.title, sectionId: s.id, notebookId: nb.id }),
  }));
  if (name && !found.some(({ p }) => p.title.toLowerCase() === name.toLowerCase())) {
    items.push({
      title: `New page “${name}”`,
      subtext: page.section.title,
      icon: <FilePlus2 size={18} />,
      onItemClick: () => {
        createPage(page.section.id, name, passwords[page.section.id] ?? passwords[here])
          .then((created) => {
            link(created);
            refreshLibrary();
          })
          .catch((err) => toast.error(errorText(err)));
      },
    });
  }
  return items;
}

function Templates({ editor }: { editor: HollowEditor }) {
  const [blank, setBlank] = useState(false);
  useEffect(() => {
    const look = () => setBlank(editor.isEmpty);
    // The shared document arrives in the editor just after it mounts.
    const timer = setTimeout(look, 30);
    const off = editor.onChange(look);
    return () => {
      clearTimeout(timer);
      off();
    };
  }, [editor]);
  if (!blank) return null;
  return (
    <div className="page-templates mt-6 flex animate-fade flex-wrap items-center gap-2 text-sm text-ink-3">
      <span className="mr-1">Or start from</span>
      {TEMPLATES.map((t) => (
        <button
          key={t.name}
          type="button"
          onClick={() => {
            editor.replaceBlocks(editor.document, t.blocks);
            editor.setTextCursorPosition(editor.document[1], "start");
            editor.focus();
          }}
          className="h-8 rounded-control bg-well px-3 text-[0.8125rem] text-ink-2 transition-colors hover:bg-well-strong hover:text-ink pointer-coarse:h-10"
        >
          {t.name}
        </button>
      ))}
    </div>
  );
}

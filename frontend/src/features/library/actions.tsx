import { useQuery } from "@tanstack/react-query";
import { ArrowRightLeft, FilePlus2, KeyRound, Lock, LockOpen, Pencil, Plus, Trash2, Waypoints } from "lucide-react";
import { toast } from "sonner";
import { create } from "zustand";
import { askText, confirm } from "@/components/ui/ask";
import type { MenuEntry } from "@/components/ui/Menu";
import {
  ApiError,
  createNotebook,
  createPage,
  createSection,
  deleteNotebook,
  deletePage,
  deleteSection,
  errorText,
  fetchNotebooks,
  lock,
  movePage,
  openDaily,
  removeLock,
  renameNotebook,
  renamePage,
  renameSection,
  restoreNotebook,
  restorePage,
  restoreSection,
  unlock,
  type Lockable,
} from "@/lib/api";
import { flushEdits } from "@/lib/flush";
import { go } from "@/lib/nav";
import { keys, queryClient } from "@/lib/query";
import { mapPath, matchRoute, notebookPath, pagePath } from "@/lib/routes";
import type { Notebook, PageMeta, Section } from "@/lib/types";
import { passwordFor, useUnlock } from "@/stores/unlock";

export const useNotebooks = () => useQuery({ queryKey: keys.notebooks, queryFn: fetchNotebooks });

type Passwords = Record<string, string>;
export const notebookSealed = (nb: { id: string; isLocked: boolean }, passwords: Passwords) =>
  nb.isLocked && !passwords[nb.id];
export const sectionSealed = (s: { id: string; notebookId: string; isLocked: boolean }, passwords: Passwords) =>
  s.isLocked && !passwords[s.id] && !passwords[s.notebookId];

export const pageCount = (nb: Notebook) => nb.sections.reduce((sum, s) => sum + s.pages.length, 0);
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function refreshLibrary() {
  void queryClient.invalidateQueries({ queryKey: keys.notebooks });
  void queryClient.invalidateQueries({ queryKey: keys.recent });
  void queryClient.invalidateQueries({ queryKey: keys.trash });
}

/** Run an action and say what went wrong, if anything did. */
async function attempt<T>(run: () => Promise<T>): Promise<T | undefined> {
  try {
    return await run();
  } catch (err) {
    toast.error(errorText(err));
  }
}

const notebookOf = (id: string) =>
  queryClient.getQueryData<Notebook[]>(keys.notebooks)?.find((nb) => nb.id === id);
/** The notebook on screen, for shortcuts that act on "this" notebook. */
export const currentNotebook = () => {
  const list = queryClient.getQueryData<Notebook[]>(keys.notebooks);
  const id = matchRoute(location.pathname)?.params.notebookId;
  return list?.find((nb) => nb.id === id) ?? list?.[0];
};

// ── Locks ──

/** Asks for the password until it is right. False when the person gave up. */
export async function unlockWith(kind: Lockable, item: { id: string; title: string }) {
  const password = await askText({
    title: `Open “${item.title}”`,
    description: kind === "sections" ? "This section has its own password." : "This notebook is locked.",
    label: "Password",
    action: "Open",
    password: "current",
    submit: (value) => unlock(kind, item.id, value),
  });
  if (password === null) return false;
  useUnlock.getState().remember(item.id, password);
  return true;
}

const openSection = (section: Section) =>
  section.isLocked && sectionSealed(section, useUnlock.getState().passwords) ? unlockWith("sections", section) : true;

/** Run something that needs a section's content, asking for the password if we don't have the right one. */
async function withSection<T>(section: Section, run: (password?: string) => Promise<T>) {
  if (!(await openSection(section))) return;
  try {
    return await run(passwordFor(section));
  } catch (err) {
    // Locked separately from its notebook, with a password of its own.
    if (!section.isLocked || !(err instanceof ApiError) || err.status !== 401) throw err;
    if (await unlockWith("sections", section)) return run(passwordFor(section));
  }
}

const LOCK_NOTE = "Everything inside is encrypted with it. If you forget it, nobody can open this again, not even you.";

export async function lockItem(kind: Lockable, item: { id: string; title: string }) {
  await flushEdits();
  const password = await askText({
    title: `Lock “${item.title}”`,
    description: LOCK_NOTE,
    label: "New password",
    action: "Lock",
    password: "new",
    submit: (value) => lock(kind, item.id, value),
  });
  if (password === null) return;
  useUnlock.getState().remember(item.id, password);
  refreshLibrary();
  void queryClient.invalidateQueries({ queryKey: ["page"] });
  toast("Locked", { description: "It stays open here until you close Hollow or seal it." });
}

export async function unlockForGood(kind: Lockable, item: { id: string; title: string }) {
  await flushEdits();
  const password = await askText({
    title: `Remove the password from “${item.title}”`,
    description: "Its pages become readable without one.",
    label: "Current password",
    action: "Remove password",
    password: "current",
    submit: (value) => removeLock(kind, item.id, value),
  });
  if (password === null) return;
  refreshLibrary();
  void queryClient.invalidateQueries({ queryKey: ["page"] });
}

/** Forget the password, so the next look needs it again. */
export async function seal(item: Notebook | Section) {
  await flushEdits();
  const sections = "sections" in item ? item.sections : [item];
  useUnlock.getState().forget(item.id, ...sections.map((s) => s.id));
  for (const page of sections.flatMap((s) => s.pages)) queryClient.removeQueries({ queryKey: ["page", page.id] });
}

// ── Creating ──

export async function newNotebook() {
  let created: Notebook | undefined;
  await askText({
    title: "New notebook",
    label: "Name",
    placeholder: "Field notes",
    action: "Create",
    submit: async (title) => (created = await createNotebook(title)),
  });
  if (!created) return;
  refreshLibrary();
  go(notebookPath(created.id));
}

export async function newSection(notebook: Notebook) {
  const { passwords } = useUnlock.getState();
  if (notebookSealed(notebook, passwords) && !(await unlockWith("notebooks", notebook))) return;
  const title = await askText({
    title: "New section",
    description: `In “${notebook.title}”`,
    label: "Name",
    placeholder: "Ideas",
    action: "Create",
    submit: (value) => createSection(notebook.id, value, useUnlock.getState().passwords[notebook.id]),
  });
  if (title !== null) refreshLibrary();
}

/** The page that was just made here: its title is waiting to be typed. */
export const useFreshPage = create<{ id: string | null }>()(() => ({ id: null }));

export const newPage = (section: Section) =>
  attempt(async () => {
    const page = await withSection(section, (password) => createPage(section.id, UNTITLED, password));
    if (!page) return;
    refreshLibrary();
    useFreshPage.setState({ id: page.id });
    go(pagePath(page));
  });

/** Today's journal page, created when there isn't one yet. */
export const openJournal = () =>
  attempt(async () => {
    // The names the server uses for the journal.
    const section = queryClient
      .getQueryData<Notebook[]>(keys.notebooks)
      ?.find((nb) => nb.title === "Journal")
      ?.sections.find((s) => s.title === "Daily notes");
    const page = section ? await withSection(section, openDaily) : await openDaily();
    if (!page) return;
    if (page.created) refreshLibrary();
    go(pagePath(page));
  });

// ── Changing ──

/** What a page is called until someone names it. */
export const UNTITLED = "Untitled";

/** Show a page's new title everywhere, before the server has answered. */
export const retitle = (pageId: string, title: string) =>
  queryClient.setQueryData<Notebook[]>(keys.notebooks, (list) =>
    list?.map((nb) => ({
      ...nb,
      sections: nb.sections.map((s) => ({ ...s, pages: s.pages.map((p) => (p.id === pageId ? { ...p, title } : p)) })),
    }))
  );

export async function renameItem(kind: "notebook" | "section" | "page", item: { id: string; title: string }) {
  const save = { notebook: renameNotebook, section: renameSection, page: renamePage }[kind];
  const title = await askText({
    title: `Rename ${kind}`,
    label: "Name",
    initial: item.title,
    action: "Save",
    submit: (value) => save(item.id, value),
  });
  if (title === null) return;
  refreshLibrary();
  if (kind === "page") void queryClient.invalidateQueries({ queryKey: ["page", item.id] });
}

function offerUndo(what: string, title: string, restore: () => Promise<unknown>) {
  toast(`${what} moved to the recycle bin`, {
    description: title,
    duration: 8000,
    action: { label: "Undo", onClick: () => void attempt(restore).then(refreshLibrary) },
  });
}

/** Leave a screen whose subject is gone. */
const leaveIfInside = (path: string, to: string) => {
  if (location.pathname === path || location.pathname.startsWith(`${path}/`)) go(to, { replace: true });
};

export const trashPage = (page: PageMeta, section: { id: string; notebookId: string }) =>
  attempt(async () => {
    await flushEdits();
    await deletePage(page.id);
    leaveIfInside(pagePath({ id: page.id, sectionId: section.id, notebookId: section.notebookId }), notebookPath(section.notebookId));
    refreshLibrary();
    offerUndo("Page", page.title, () => restorePage(page.id));
  });

export const trashSection = (section: Section) =>
  attempt(async () => {
    const count = section.pages.length;
    if (
      count &&
      !(await confirm({
        title: `Delete “${section.title}”?`,
        description: `Its ${plural(count, "page")} go to the recycle bin with it, for 7 days.`,
        action: "Delete section",
        danger: true,
      }))
    )
      return;
    await flushEdits();
    await deleteSection(section.id);
    leaveIfInside(`${notebookPath(section.notebookId)}/sections/${section.id}`, notebookPath(section.notebookId));
    refreshLibrary();
    offerUndo("Section", section.title, () => restoreSection(section.id));
  });

export const trashNotebook = (notebook: Notebook) =>
  attempt(async () => {
    const count = pageCount(notebook);
    if (
      count &&
      !(await confirm({
        title: `Delete “${notebook.title}”?`,
        description: `Its ${plural(count, "page")} go to the recycle bin with it, for 7 days.`,
        action: "Delete notebook",
        danger: true,
      }))
    )
      return;
    await flushEdits();
    await deleteNotebook(notebook.id);
    leaveIfInside(notebookPath(notebook.id), "/notebooks");
    refreshLibrary();
    offerUndo("Notebook", notebook.title, () => restoreNotebook(notebook.id));
  });

interface Picking {
  title: string;
  exclude?: string;
  resolve: (section: Section | null) => void;
}
/** What the dialog that picks a section is asking for. */
export const usePicking = create<{ asking: Picking | null; open: boolean }>()(() => ({ asking: null, open: false }));
const pickSection = (title: string, exclude?: string) =>
  new Promise<Section | null>((resolve) => usePicking.setState({ asking: { title, exclude, resolve }, open: true }));

export const moveToSection = (page: PageMeta, from: Section) =>
  attempt(async () => {
    const to = await pickSection(`Move “${page.title}” to`, from.id);
    if (!to) return;
    await flushEdits();
    if (!(await openSection(to))) return;
    const moved = await withSection(from, (password) => movePage(page.id, to.id, password, passwordFor(to)));
    if (!moved) return;
    queryClient.setQueryData<Notebook[]>(keys.notebooks, (list) =>
      list?.map((nb) => ({
        ...nb,
        sections: nb.sections.map((s) => {
          const pages = s.pages.filter((p) => p.id !== page.id);
          return { ...s, pages: s.id === to.id ? [...pages, page] : pages };
        }),
      }))
    );
    queryClient.removeQueries({ queryKey: ["page", page.id] });
    const here = pagePath({ id: page.id, sectionId: from.id, notebookId: from.notebookId });
    if (location.pathname === here) go(pagePath(moved), { replace: true });
    refreshLibrary();
    toast(`Moved to ${to.title}`, { description: page.title });
  });

/** A new page from anywhere: next to the open one, or in a section of your choice. */
export async function newPageAnywhere() {
  const notebooks = queryClient.getQueryData<Notebook[]>(keys.notebooks) ?? [];
  const sections = notebooks.flatMap((nb) => nb.sections);
  if (!sections.length) return notebooks.length ? newSection(notebooks[0]) : newNotebook();
  const here = sections.find((s) => s.id === matchRoute(location.pathname)?.params.sectionId);
  const section = here ?? (sections.length === 1 ? sections[0] : await pickSection("New page in"));
  if (section) await newPage(section);
}

// ── Menus, the same wherever an item appears ──

function lockEntries(kind: Lockable, item: Notebook | Section, sealed: boolean): MenuEntry[] {
  if (!item.isLocked) return [{ label: "Lock with a password…", icon: <Lock />, onSelect: () => void lockItem(kind, item) }];
  return [
    sealed
      ? { label: "Unlock…", icon: <LockOpen />, onSelect: () => void unlockWith(kind, item) }
      : { label: "Seal again", icon: <Lock />, onSelect: () => void seal(item) },
    { label: "Remove password…", icon: <KeyRound />, onSelect: () => void unlockForGood(kind, item) },
  ];
}

export function notebookMenu(nb: Notebook, passwords: Passwords): MenuEntry[] {
  const sealed = notebookSealed(nb, passwords);
  return [
    !sealed && { label: "New section…", icon: <Plus />, onSelect: () => void newSection(nb) },
    !sealed && { label: "Open map", icon: <Waypoints />, onSelect: () => go(mapPath(nb.id)) },
    { label: "Rename…", icon: <Pencil />, onSelect: () => void renameItem("notebook", nb) },
    ...lockEntries("notebooks", nb, sealed),
    "line",
    { label: "Delete", icon: <Trash2 />, danger: true, onSelect: () => void trashNotebook(nb) },
  ];
}

export function sectionMenu(section: Section, passwords: Passwords): MenuEntry[] {
  return [
    { label: "New page", icon: <FilePlus2 />, onSelect: () => void newPage(section) },
    { label: "Rename…", icon: <Pencil />, onSelect: () => void renameItem("section", section) },
    // A section in a locked notebook follows the notebook's lock.
    ...(notebookOf(section.notebookId)?.isLocked && section.isLocked
      ? []
      : lockEntries("sections", section, sectionSealed(section, passwords))),
    "line",
    { label: "Delete", icon: <Trash2 />, danger: true, onSelect: () => void trashSection(section) },
  ];
}

export function pageMenu(page: PageMeta, section: Section): MenuEntry[] {
  return [
    { label: "Rename…", icon: <Pencil />, onSelect: () => void renameItem("page", page) },
    { label: "Move to…", icon: <ArrowRightLeft />, onSelect: () => void moveToSection(page, section) },
    "line",
    { label: "Delete", icon: <Trash2 />, danger: true, onSelect: () => void trashPage(page, section) },
  ];
}

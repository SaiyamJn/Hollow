import { useEffect, useState } from "react";
import clsx from "clsx";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRightLeft,
  ChevronRight,
  FileText,
  Layers,
  Lock,
  LockOpen,
  Pencil,
  Plus,
  ShieldOff,
  Trash2,
  Waypoints,
} from "lucide-react";
import {
  createPage,
  createSection,
  deleteNotebook,
  deletePage,
  deleteSection,
  fetchNotebooks,
  lockNotebook,
  lockSection,
  movePage,
  renameNotebook,
  renamePage,
  renameSection,
  reorderPages,
  reorderSections,
  removeNotebookLock,
  removeSectionLock,
  unlockNotebook,
  unlockSection,
} from "../lib/api";
import type { Section } from "../lib/types";
import { useUnlockStore } from "../stores/unlock";
import { useUiStore } from "../stores/ui";
import { PasswordDialog } from "../components/PasswordDialog";
import { SortableVerticalList } from "../components/SortableVerticalList";
import { EmptyState } from "../components/EmptyState";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { PageHeader } from "../components/PageHeader";
import { TitleDialog } from "../components/TitleDialog";
import { Button } from "../components/ui/button";
import { Dialog, DialogContent } from "../components/ui/dialog";
import { shouldHandleItemDelete } from "../lib/keys";

type DialogKind =
  | { kind: "unlock-notebook" }
  | { kind: "unlock-section"; section: Section; thenOpen?: { pageId: string; title: string }; thenCreatePage?: boolean }
  | { kind: "lock-notebook" }
  | { kind: "lock-section"; section: Section }
  | { kind: "remove-lock-notebook" }
  | { kind: "remove-lock-section"; section: Section }
  | { kind: "new-section" }
  | { kind: "new-page"; section: Section }
  | { kind: "move-page"; pageId: string; pageTitle: string; fromSectionId: string }
  | null;

type EditTarget =
  | { kind: "notebook"; title: string }
  | { kind: "section"; section: Section; title: string }
  | { kind: "page"; id: string; title: string }
  | null;

// Inside one notebook: sections drop down into pages (matches the mobile drill-down).
export default function NotebookDetail() {
  const { notebookId } = useParams<{ notebookId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const setActiveNotebook = useUiStore((s) => s.setActiveNotebook);
  const unlockStore = useUnlockStore();
  const { sectionPasswords, notebookPasswords, unlockedNotebooks } = unlockStore;

  const { data: notebooks, isLoading } = useQuery({ queryKey: ["notebooks"], queryFn: fetchNotebooks });
  const notebook = notebooks?.find((nb) => nb.id === notebookId);

  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteSectionTarget, setDeleteSectionTarget] = useState<Section | null>(null);
  const [deletePageTarget, setDeletePageTarget] = useState<{ id: string; title: string } | null>(null);
  const [editTarget, setEditTarget] = useState<EditTarget>(null);
  const [activeItem, setActiveItem] = useState<
    | { kind: "notebook" }
    | { kind: "section"; section: Section }
    | { kind: "page"; id: string; title: string }
    | null
  >(null);
  const [moveSectionId, setMoveSectionId] = useState("");

  useEffect(() => {
    if (notebookId) setActiveNotebook(notebookId);
  }, [notebookId, setActiveNotebook]);

  useEffect(() => {
    if (notebook?.isLocked && !unlockedNotebooks[notebook.id]) {
      setDialog({ kind: "unlock-notebook" });
    }
  }, [notebook, unlockedNotebooks]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!shouldHandleItemDelete(e)) return;
      if (notebook?.isLocked && !unlockedNotebooks[notebook.id]) return;
      if (!activeItem) return;
      e.preventDefault();
      if (activeItem.kind === "notebook") setConfirmDelete(true);
      else if (activeItem.kind === "section") setDeleteSectionTarget(activeItem.section);
      else setDeletePageTarget({ id: activeItem.id, title: activeItem.title });
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeItem, notebook, unlockedNotebooks]);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["notebooks"] });

  const createSec = useMutation({
    mutationFn: (title: string) =>
      createSection(
        notebookId!,
        title,
        notebookPasswords[notebookId!] ??
          (notebook?.sections ?? []).map((s) => sectionPasswords[s.id]).find(Boolean)
      ),
    onSuccess: (sec) => {
      invalidate();
      const pw =
        notebookPasswords[notebookId!] ??
        (notebook?.sections ?? []).map((s) => sectionPasswords[s.id]).find(Boolean);
      if (pw && sec.isLocked) unlockStore.setSectionPassword(sec.id, pw);
      setExpanded((s) => new Set(s).add(sec.id));
      setDialog(null);
    },
  });

  const createPg = useMutation({
    mutationFn: ({ section, title }: { section: Section; title: string }) =>
      createPage(section.id, title, sectionPasswords[section.id]),
    onSuccess: (page, vars) => {
      invalidate();
      setDialog(null);
      navigate(`/notebooks/${notebookId}/sections/${vars.section.id}/pages/${page.id}`, {
        state: { autoFocus: true },
      });
    },
  });

  const removeNotebook = useMutation({
    mutationFn: () => deleteNotebook(notebookId!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notebooks"] });
      setActiveNotebook(null);
      navigate("/notebooks");
    },
  });

  const removeSection = useMutation({
    mutationFn: (id: string) => deleteSection(id),
    onSuccess: () => {
      invalidate();
      setDeleteSectionTarget(null);
    },
  });

  const removePage = useMutation({
    mutationFn: (id: string) => deletePage(id),
    onSuccess: () => {
      invalidate();
      setDeletePageTarget(null);
    },
  });

  const movePg = useMutation({
    mutationFn: ({ pageId, sectionId }: { pageId: string; sectionId: string }) => movePage(pageId, sectionId),
    onSuccess: () => {
      invalidate();
      setDialog(null);
      setMoveSectionId("");
    },
  });

  const rename = useMutation({
    mutationFn: async (title: string) => {
      if (!editTarget) return;
      if (editTarget.kind === "notebook") await renameNotebook(notebookId!, title);
      else if (editTarget.kind === "section") await renameSection(editTarget.section.id, title);
      else await renamePage(editTarget.id, title);
    },
    onSuccess: () => {
      invalidate();
      setEditTarget(null);
    },
  });

  function toggleSection(sec: Section) {
    if (sec.isLocked && !sectionPasswords[sec.id]) {
      setDialog({ kind: "unlock-section", section: sec });
      return;
    }
    setExpanded((prev) => {
      const next = new Set(prev);
      next.has(sec.id) ? next.delete(sec.id) : next.add(sec.id);
      return next;
    });
  }

  function openPage(sec: Section, pageId: string, title: string) {
    if (sec.isLocked && !sectionPasswords[sec.id]) {
      setDialog({ kind: "unlock-section", section: sec, thenOpen: { pageId, title } });
      return;
    }
    navigate(`/notebooks/${notebookId}/sections/${sec.id}/pages/${pageId}`);
  }

  function startNewPage(sec: Section) {
    if (sec.isLocked && !sectionPasswords[sec.id]) {
      setDialog({ kind: "unlock-section", section: sec, thenCreatePage: true });
      return;
    }
    setExpanded((s) => new Set(s).add(sec.id));
    setDialog({ kind: "new-page", section: sec });
  }

  if (isLoading) {
    return <p className="page max-w-3xl text-sm text-secondary">Loading…</p>;
  }

  if (!notebook) {
    return (
      <div className="page max-w-3xl space-y-3">
        <p className="text-sm text-secondary">Notebook not found.</p>
        <Link to="/notebooks" className="text-sm text-accent hover:underline">
          Back to notebooks
        </Link>
      </div>
    );
  }

  const sealed = notebook.isLocked && !unlockedNotebooks[notebook.id];
  const sections = notebook.sections ?? [];
  const pageCount = sections.reduce((n, s) => n + (s.pages ?? []).length, 0);
  const headerActions = [
    {
      label: "Rename notebook",
      icon: Pencil,
      onClick: () => setEditTarget({ kind: "notebook", title: notebook.title }),
    },
    !notebook.isLocked && {
      label: "Lock notebook",
      icon: LockOpen,
      onClick: () => setDialog({ kind: "lock-notebook" }),
    },
    notebook.isLocked &&
      !sealed && {
        label: "Re-lock for this session",
        icon: Lock,
        onClick: () =>
          unlockStore.relockNotebook(
            notebook.id,
            sections.map((s) => s.id)
          ),
      },
    notebook.isLocked && {
      label: "Remove password",
      icon: ShieldOff,
      onClick: () => setDialog({ kind: "remove-lock-notebook" }),
    },
    !sealed && { label: "Graph", icon: Waypoints, onClick: () => navigate(`/notebooks/${notebook.id}/graph`) },
    { label: "Delete notebook", icon: Trash2, onClick: () => setConfirmDelete(true) },
  ].filter((a) => !!a);

  return (
    <div className="page max-w-3xl animate-rise-in">
      <Link to="/notebooks" className="link-quiet -ml-2.5 mb-3">
        <ArrowLeft size={13} /> Notebooks
      </Link>

      <div onMouseEnter={() => setActiveItem({ kind: "notebook" })}>
        <PageHeader
          title={notebook.title}
          subtitle={
            sealed
              ? "Sealed. Unlock to browse."
              : `${sections.length} ${sections.length === 1 ? "section" : "sections"}, ${pageCount} ${pageCount === 1 ? "page" : "pages"}`
          }
        >
          {headerActions.map(({ label, icon: Icon, onClick }) => (
            <button
              key={label}
              type="button"
              title={label}
              aria-label={label}
              onClick={onClick}
              className="rounded-xl p-2.5 text-secondary hover:bg-accent-soft hover:text-primary"
            >
              <Icon size={16} />
            </button>
          ))}
          {!sealed && (
            <Button variant="accent" className="ml-1.5" onClick={() => setDialog({ kind: "new-section" })}>
              <Plus size={15} /> Section
            </Button>
          )}
        </PageHeader>
      </div>

      {sealed ? (
        <EmptyState
          icon={Lock}
          title="This notebook is sealed"
          action={
            <Button variant="accent" onClick={() => setDialog({ kind: "unlock-notebook" })}>
              Unlock
            </Button>
          }
        />
      ) : (
        <>
          {sections.length === 0 && (
            <EmptyState
              icon={Layers}
              title="No sections yet"
              subtitle="Sections group your pages. Add one and start writing."
            />
          )}
          <SortableVerticalList
            items={sections}
            enabled={true}
            className="divide-y divide-border/60"
            onReorder={async (ids) => {
              await reorderSections(notebook.id, ids);
              void queryClient.invalidateQueries({ queryKey: ["notebooks"] });
            }}
            renderItem={(sec, { grip }) => {
            const secSealed = sec.isLocked && !sectionPasswords[sec.id];
            const open = expanded.has(sec.id) && !secSealed;
            return (
              <div
                onMouseEnter={() => setActiveItem({ kind: "section", section: sec })}
              >
                <div
                  className="group flex items-center gap-1 py-2"
                  onMouseEnter={() => setActiveItem({ kind: "section", section: sec })}
                >
                  {grip}
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 items-center gap-3 px-1.5 py-2 text-left"
                    aria-expanded={open}
                    onClick={() => toggleSection(sec)}
                  >
                    <ChevronRight
                      size={16}
                      className={clsx(
                        "shrink-0 text-secondary transition-transform duration-300",
                        open && "rotate-90 text-accent"
                      )}
                    />
                    <span className="flex-1 truncate text-base font-medium transition-colors group-hover:text-accent">
                      {sec.title}
                    </span>
                    {sec.isLocked && (
                      <Lock size={12} className={secSealed ? "text-secondary" : "text-accent"} />
                    )}
                    <span className="text-xs text-secondary">{(sec.pages ?? []).length}</span>
                  </button>
                  <div className="row-actions flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      title="New page"
                      className="p-1.5 rounded-md text-secondary hover:text-accent"
                      onClick={() => startNewPage(sec)}
                    >
                      <Plus size={14} />
                    </button>
                    <button
                      type="button"
                      title="Rename section"
                      className="p-1.5 rounded-md text-secondary hover:text-primary"
                      onClick={() => setEditTarget({ kind: "section", section: sec, title: sec.title })}
                    >
                      <Pencil size={14} />
                    </button>
                    {!sec.isLocked && (
                      <button
                        type="button"
                        title="Lock section"
                        className="p-1.5 rounded-md text-secondary hover:text-primary"
                        onClick={() => setDialog({ kind: "lock-section", section: sec })}
                      >
                        <LockOpen size={14} />
                      </button>
                    )}
                    {sec.isLocked && sectionPasswords[sec.id] && (
                      <button
                        type="button"
                        title="Re-lock for this session"
                        className="p-1.5 rounded-md text-secondary hover:text-primary"
                        onClick={() => unlockStore.relockSection(sec.id)}
                      >
                        <Lock size={14} />
                      </button>
                    )}
                    {sec.isLocked && (
                      <button
                        type="button"
                        title="Remove password"
                        className="p-1.5 rounded-md text-secondary hover:text-primary"
                        onClick={() => setDialog({ kind: "remove-lock-section", section: sec })}
                      >
                        <ShieldOff size={14} />
                      </button>
                    )}
                    <button
                      type="button"
                      title="Delete section"
                      className="p-1.5 rounded-md text-secondary hover:text-danger"
                      onClick={() => setDeleteSectionTarget(sec)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {open && (
                  <div className="ml-4 animate-rise-in border-l border-border pb-3 pl-5">
                    <SortableVerticalList
                      items={sec.pages ?? []}
                      enabled={true}
                      onReorder={async (ids) => {
                        await reorderPages(sec.id, ids);
                        void queryClient.invalidateQueries({ queryKey: ["notebooks"] });
                      }}
                      renderItem={(page, { grip: pageGrip }) => (
                      <div
                        className="group flex items-center gap-1 rounded-xl transition-colors hover:bg-accent-soft"
                        onMouseEnter={() => setActiveItem({ kind: "page", id: page.id, title: page.title })}
                      >
                        {pageGrip}
                        <button
                          type="button"
                          className="flex-1 flex items-center gap-2 px-2 py-2 text-sm text-secondary
                                     hover:text-primary text-left min-w-0"
                          onClick={() => openPage(sec, page.id, page.title)}
                        >
                          <FileText size={13} className="shrink-0" />
                          <span className="truncate flex-1">{page.title}</span>
                        </button>
                        <div className="row-actions flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            title="Move to section"
                            className="p-1.5 rounded-md text-secondary hover:text-primary shrink-0"
                            onClick={() => {
                              setMoveSectionId("");
                              setDialog({ kind: "move-page", pageId: page.id, pageTitle: page.title, fromSectionId: sec.id });
                            }}
                          >
                            <ArrowRightLeft size={13} />
                          </button>
                          <button
                            type="button"
                            title="Rename page"
                            className="p-1.5 rounded-md text-secondary hover:text-primary shrink-0"
                            onClick={() => setEditTarget({ kind: "page", id: page.id, title: page.title })}
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            title="Delete page"
                            className="p-1.5 rounded-md text-secondary hover:text-danger shrink-0"
                            onClick={() => setDeletePageTarget({ id: page.id, title: page.title })}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                      )}
                    />
                    <button
                      type="button"
                      className="flex w-full items-center gap-2 rounded-xl px-2 py-2 text-sm text-secondary hover:text-accent"
                      onClick={() => startNewPage(sec)}
                    >
                      <Plus size={13} /> New page
                    </button>
                  </div>
                )}
              </div>
            );
            }}
          />
        </>
      )}

      <PasswordDialog
        open={
          dialog?.kind === "unlock-notebook" ||
          dialog?.kind === "unlock-section" ||
          dialog?.kind === "lock-notebook" ||
          dialog?.kind === "lock-section" ||
          dialog?.kind === "remove-lock-notebook" ||
          dialog?.kind === "remove-lock-section"
        }
        onOpenChange={(o) => !o && setDialog(null)}
        title={
          dialog?.kind === "unlock-section"
            ? `Unlock "${dialog.section.title}"`
            : dialog?.kind === "lock-section"
              ? `Lock "${dialog.section.title}"`
              : dialog?.kind === "remove-lock-section"
                ? `Remove password from "${dialog.section.title}"`
                : dialog?.kind === "lock-notebook"
                  ? `Lock "${notebook.title}"`
                  : dialog?.kind === "remove-lock-notebook"
                    ? `Remove password from "${notebook.title}"`
                    : `Unlock "${notebook.title}"`
        }
        submitLabel={
          dialog?.kind?.startsWith("remove-lock")
            ? "Remove"
            : dialog?.kind?.startsWith("lock")
              ? "Lock"
              : "Unlock"
        }
        minLength={dialog?.kind?.startsWith("lock") && !dialog?.kind.startsWith("remove") ? 8 : undefined}
        onSubmit={async (password) => {
          try {
            if (dialog?.kind === "unlock-notebook") {
              await unlockNotebook(notebook.id, password);
              unlockStore.unlockNotebook(
                notebook.id,
                (notebook.sections ?? []).filter((s) => s.isLocked).map((s) => s.id),
                password
              );
            } else if (dialog?.kind === "unlock-section") {
              await unlockSection(dialog.section.id, password);
              unlockStore.setSectionPassword(dialog.section.id, password);
              setExpanded((s) => new Set(s).add(dialog.section.id));
              if (dialog.thenOpen) {
                navigate(
                  `/notebooks/${notebookId}/sections/${dialog.section.id}/pages/${dialog.thenOpen.pageId}`
                );
              } else if (dialog.thenCreatePage) {
                const section = dialog.section;
                window.setTimeout(() => setDialog({ kind: "new-page", section }), 0);
              }
            } else if (dialog?.kind === "lock-notebook") {
              await lockNotebook(notebook.id, password);
              unlockStore.unlockNotebook(
                notebook.id,
                (notebook.sections ?? []).map((s) => s.id),
                password
              );
              invalidate();
            } else if (dialog?.kind === "lock-section") {
              await lockSection(dialog.section.id, password);
              unlockStore.setSectionPassword(dialog.section.id, password);
              invalidate();
            } else if (dialog?.kind === "remove-lock-notebook") {
              await removeNotebookLock(notebook.id, password);
              unlockStore.relockNotebook(
                notebook.id,
                (notebook.sections ?? []).map((s) => s.id)
              );
              invalidate();
            } else if (dialog?.kind === "remove-lock-section") {
              await removeSectionLock(dialog.section.id, password);
              unlockStore.relockSection(dialog.section.id);
              invalidate();
            }
            return null;
          } catch (err: any) {
            return err.response?.data?.error ?? "Something went wrong";
          }
        }}
      />

      <TitleDialog
        open={dialog?.kind === "new-section" || dialog?.kind === "new-page"}
        onOpenChange={(o) => {
          if (o) return;
          setDialog(null);
          createSec.reset();
          createPg.reset();
        }}
        heading={dialog?.kind === "new-page" ? `New page in “${dialog.section.title}”` : "New section"}
        submitLabel="Create"
        busy={createSec.isPending || createPg.isPending}
        error={createSec.error || createPg.error}
        onSubmit={(title) => {
          if (dialog?.kind === "new-section") createSec.mutate(title);
          if (dialog?.kind === "new-page") createPg.mutate({ section: dialog.section, title });
        }}
      />

      <Dialog
        open={dialog?.kind === "move-page"}
        onOpenChange={(o) => {
          if (!o) {
            setDialog(null);
            setMoveSectionId("");
            movePg.reset();
          }
        }}
      >
        <DialogContent
          title={
            dialog?.kind === "move-page"
              ? `Move “${dialog.pageTitle}” to section`
              : "Move page"
          }
        >
          {dialog?.kind === "move-page" && notebook && (
            <div className="space-y-3">
              <select
                className="field"
                aria-label="Section"
                value={moveSectionId}
                onChange={(e) => setMoveSectionId(e.target.value)}
              >
                <option value="">Choose section…</option>
                {(notebook.sections ?? [])
                  .filter((s) => s.id !== dialog.fromSectionId)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
              </select>
              {(movePg.error as any)?.response?.data?.error && (
                <p className="text-sm text-danger">
                  {(movePg.error as any).response.data.error}
                </p>
              )}
              <Button
                variant="accent"
                className="w-full"
                disabled={!moveSectionId || movePg.isPending}
                onClick={() =>
                  movePg.mutate({ pageId: dialog.pageId, sectionId: moveSectionId })
                }
              >
                {movePg.isPending ? "Moving…" : "Move page"}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <TitleDialog
        open={editTarget !== null}
        onOpenChange={(o) => {
          if (o) return;
          setEditTarget(null);
          rename.reset();
        }}
        heading={`Rename ${editTarget?.kind ?? "notebook"}`}
        initial={editTarget?.title}
        submitLabel="Save"
        busy={rename.isPending}
        error={rename.error}
        onSubmit={(title) => rename.mutate(title)}
      />

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete notebook?"
        message={`“${notebook.title}” and all its sections and pages will be permanently removed.`}
        confirmBusy={removeNotebook.isPending}
        onConfirm={() => removeNotebook.mutate()}
      />
      <ConfirmDialog
        open={deleteSectionTarget !== null}
        onOpenChange={(o) => !o && setDeleteSectionTarget(null)}
        title="Delete section?"
        message={`“${deleteSectionTarget?.title}” and all its pages will be permanently removed.`}
        confirmBusy={removeSection.isPending}
        onConfirm={() => deleteSectionTarget && removeSection.mutate(deleteSectionTarget.id)}
      />
      <ConfirmDialog
        open={deletePageTarget !== null}
        onOpenChange={(o) => !o && setDeletePageTarget(null)}
        title="Move to recycle bin?"
        message={`Move “${deletePageTarget?.title}” to the recycle bin? You can restore it within 7 days.`}
        confirmLabel="Move"
        confirmBusy={removePage.isPending}
        onConfirm={() => deletePageTarget && removePage.mutate(deletePageTarget.id)}
      />
    </div>
  );
}

import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, LockOpen, Pencil, Plus, ShieldOff, Trash2 } from "lucide-react";
import {
  createNotebook,
  deleteNotebook,
  fetchNotebooks,
  lockNotebook,
  renameNotebook,
  removeNotebookLock,
  unlockNotebook,
} from "../lib/api";
import type { Notebook } from "../lib/types";
import { useUnlockStore } from "../stores/unlock";
import { useUiStore } from "../stores/ui";
import { PasswordDialog } from "../components/PasswordDialog";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { PageHeader } from "../components/PageHeader";
import { TitleDialog } from "../components/TitleDialog";
import { shouldHandleItemDelete } from "../lib/keys";

export default function Notebooks() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const setActiveNotebook = useUiStore((s) => s.setActiveNotebook);
  const unlockedNotebooks = useUnlockStore((s) => s.unlockedNotebooks);
  const unlockStore = useUnlockStore();

  const { data: notebooks, isLoading } = useQuery({ queryKey: ["notebooks"], queryFn: fetchNotebooks });
  const [createOpen, setCreateOpen] = useState(false);
  const [unlockNb, setUnlockNb] = useState<Notebook | null>(null);
  const [lockNb, setLockNb] = useState<Notebook | null>(null);
  const [deleteNb, setDeleteNb] = useState<Notebook | null>(null);
  const [editNb, setEditNb] = useState<Notebook | null>(null);
  const [removeLockNb, setRemoveLockNb] = useState<Notebook | null>(null);
  const [hoverNb, setHoverNb] = useState<Notebook | null>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!shouldHandleItemDelete(e) || !hoverNb) return;
      e.preventDefault();
      setDeleteNb(hoverNb);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hoverNb]);

  const create = useMutation({
    mutationFn: createNotebook,
    onSuccess: (nb) => {
      queryClient.invalidateQueries({ queryKey: ["notebooks"] });
      setCreateOpen(false);
      setActiveNotebook(nb.id);
      navigate(`/notebooks/${nb.id}`);
    },
  });

  const rename = useMutation({
    mutationFn: ({ id, title: next }: { id: string; title: string }) => renameNotebook(id, next),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notebooks"] });
      setEditNb(null);
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteNotebook(id),
    onSuccess: (_void, id) => {
      queryClient.invalidateQueries({ queryKey: ["notebooks"] });
      setDeleteNb(null);
      if (useUiStore.getState().activeNotebookId === id) setActiveNotebook(null);
    },
  });

  function openNotebook(nb: Notebook) {
    if (nb.isLocked && !unlockedNotebooks[nb.id]) {
      setUnlockNb(nb);
      return;
    }
    setActiveNotebook(nb.id);
    navigate(`/notebooks/${nb.id}`);
  }

  return (
    <div className="page max-w-5xl">
      <PageHeader title="Notebooks">
        <Link to="/recycle-bin?tab=pages" className="link-quiet">
          <Trash2 size={14} /> Recycle bin
        </Link>
      </PageHeader>

      {isLoading ? (
        <p className="text-sm text-secondary">Loading…</p>
      ) : (
        <ul className="stagger grid grid-cols-2 gap-x-6 gap-y-9 sm:grid-cols-3 sm:gap-x-8 lg:grid-cols-4">
          {(notebooks ?? []).map((nb) => {
            const sealed = nb.isLocked && !unlockedNotebooks[nb.id];
            const sections = nb.sections ?? [];
            const pages = sections.reduce((n, s) => n + (s.pages ?? []).length, 0);
            const actions = [
              { label: "Rename", icon: Pencil, onClick: () => setEditNb(nb) },
              !nb.isLocked && { label: "Lock notebook", icon: LockOpen, onClick: () => setLockNb(nb) },
              nb.isLocked &&
                !sealed && {
                  label: "Re-lock for this session",
                  icon: Lock,
                  onClick: () =>
                    unlockStore.relockNotebook(
                      nb.id,
                      sections.map((s) => s.id)
                    ),
                },
              nb.isLocked && { label: "Remove password", icon: ShieldOff, onClick: () => setRemoveLockNb(nb) },
              { label: "Delete notebook", icon: Trash2, onClick: () => setDeleteNb(nb), danger: true },
            ].filter((a) => !!a);
            return (
              <li
                key={nb.id}
                className="group"
                onMouseEnter={() => setHoverNb(nb)}
                onMouseLeave={() => setHoverNb(null)}
              >
                <div className="book" data-sealed={sealed}>
                  <button type="button" className="book-body" onClick={() => openNotebook(nb)}>
                    <span className="book-cover">
                      {sealed ? (
                        <Lock size={26} strokeWidth={1.5} className="m-3 self-end text-accent" />
                      ) : (
                        <CoverMark rings={sections.length} />
                      )}
                      <span className="line-clamp-3 text-lg font-medium leading-snug tracking-tight">{nb.title}</span>
                    </span>
                  </button>
                </div>
                <div className="mt-3 flex min-h-7 items-center justify-between gap-1 pl-0.5">
                  <p className="truncate text-xs text-secondary">
                    {sealed ? "Sealed" : `${pages} ${pages === 1 ? "page" : "pages"}`}
                  </p>
                  <div className="row-actions flex">
                    {actions.map(({ label, icon: Icon, onClick, danger }) => (
                      <button
                        key={label}
                        type="button"
                        title={label}
                        aria-label={`${label}: ${nb.title}`}
                        className={`rounded-md p-1 text-secondary ${danger ? "hover:text-danger" : "hover:text-primary"}`}
                        onClick={onClick}
                      >
                        <Icon size={13} />
                      </button>
                    ))}
                  </div>
                </div>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="group/new flex aspect-[4/5] w-full flex-col items-center justify-center gap-3 rounded-2xl rounded-l-lg border border-dashed border-border text-sm text-secondary hover:border-accent hover:text-accent"
            >
              <Plus size={22} strokeWidth={1.5} className="transition-transform duration-500 group-hover/new:rotate-90" />
              {notebooks?.length ? "New notebook" : "Create your first notebook"}
            </button>
          </li>
        </ul>
      )}

      <TitleDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        heading="New notebook"
        submitLabel="Create"
        busy={create.isPending}
        error={create.error}
        onSubmit={(title) => create.mutate(title)}
      />
      <TitleDialog
        open={editNb !== null}
        onOpenChange={(o) => !o && setEditNb(null)}
        heading="Rename notebook"
        initial={editNb?.title}
        submitLabel="Save"
        busy={rename.isPending}
        error={rename.error}
        onSubmit={(title) => editNb && rename.mutate({ id: editNb.id, title })}
      />
      <ConfirmDialog
        open={deleteNb !== null}
        onOpenChange={(o) => !o && setDeleteNb(null)}
        title="Delete notebook?"
        message={`“${deleteNb?.title}” and all its sections and pages will be permanently removed.`}
        confirmBusy={remove.isPending}
        onConfirm={() => deleteNb && remove.mutate(deleteNb.id)}
      />

      <PasswordDialog
        open={unlockNb !== null}
        onOpenChange={(o) => !o && setUnlockNb(null)}
        title={unlockNb ? `Unlock "${unlockNb.title}"` : "Unlock"}
        submitLabel="Unlock"
        onSubmit={async (password) => {
          if (!unlockNb) return null;
          try {
            await unlockNotebook(unlockNb.id, password);
            unlockStore.unlockNotebook(
              unlockNb.id,
              (unlockNb.sections ?? []).filter((s) => s.isLocked).map((s) => s.id),
              password
            );
            setActiveNotebook(unlockNb.id);
            navigate(`/notebooks/${unlockNb.id}`);
            return null;
          } catch (err: any) {
            return err.response?.data?.error ?? "Wrong password";
          }
        }}
      />

      <PasswordDialog
        open={lockNb !== null}
        onOpenChange={(o) => !o && setLockNb(null)}
        title={lockNb ? `Lock "${lockNb.title}"` : "Lock"}
        submitLabel="Lock"
        minLength={8}
        onSubmit={async (password) => {
          if (!lockNb) return null;
          try {
            await lockNotebook(lockNb.id, password);
            unlockStore.unlockNotebook(
              lockNb.id,
              (lockNb.sections ?? []).map((s) => s.id),
              password
            );
            queryClient.invalidateQueries({ queryKey: ["notebooks"] });
            return null;
          } catch (err: any) {
            return err.response?.data?.error ?? "Couldn't lock notebook";
          }
        }}
      />

      <PasswordDialog
        open={removeLockNb !== null}
        onOpenChange={(o) => !o && setRemoveLockNb(null)}
        title={removeLockNb ? `Remove password from "${removeLockNb.title}"` : "Remove password"}
        submitLabel="Remove"
        onSubmit={async (password) => {
          if (!removeLockNb) return null;
          try {
            await removeNotebookLock(removeLockNb.id, password);
            unlockStore.relockNotebook(
              removeLockNb.id,
              (removeLockNb.sections ?? []).map((s) => s.id)
            );
            queryClient.invalidateQueries({ queryKey: ["notebooks"] });
            return null;
          } catch (err: any) {
            return err.response?.data?.error ?? "Couldn't remove password";
          }
        }}
      />
    </div>
  );
}

/** Cover art drawn from the notebook itself: one nested frame per section. */
function CoverMark({ rings }: { rings: number }) {
  const count = Math.min(rings, 4);
  return (
    <svg viewBox="0 0 48 48" className="w-[52%] self-end text-accent" fill="none" stroke="currentColor" aria-hidden>
      {Array.from({ length: count }, (_, i) => {
        const size = 46 - i * 8.5;
        return (
          <rect
            key={i}
            x={24 - size / 2}
            y={24 - size / 2}
            width={size}
            height={size}
            rx={size * 0.17}
            strokeWidth={1.2}
            opacity={0.35 + (0.65 * (i + 1)) / count}
          />
        );
      })}
      <rect x={20.5} y={20.5} width={7} height={7} rx={1.2} fill="currentColor" stroke="none" />
    </svg>
  );
}

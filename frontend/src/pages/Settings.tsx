import { useEffect, useState, type ReactNode } from "react";
import { KeyRound, Pencil, RotateCcw } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTheme } from "../theme/ThemeProvider";
import { useFont } from "../theme/FontProvider";
import {
  useFocusColors,
  FOCUS_COLOR_PRESETS,
  DEFAULT_FOCUS_COLORS,
  normalizeHex,
  type FocusCategory,
} from "../theme/FocusColorsProvider";
import { FOCUS_MATRIX, FOCUS_META } from "../lib/taskFocus";
import { Dialog, DialogContent } from "../components/ui/dialog";
import { useAuthStore } from "../stores/auth";
import { useUnlockStore } from "../stores/unlock";
import { disconnectSocket } from "../lib/socket";
import {
  fetchAuthSessions,
  fetchHealth,
  fetchTasks,
  logoutAuthSession,
  revokeAuthSession,
  revokeOtherAuthSessions,
} from "../lib/api";
import {
  APP_BUILD,
  APP_COPYRIGHT,
  APP_PLATFORM,
  APP_TAGLINE,
  APP_VERSION,
} from "../lib/appInfo";
import { FONT_OPTIONS } from "../lib/fonts";
import { notifyDueTasks, remindersPref, setRemindersEnabled } from "../lib/notify";
import {
  KEYBIND_DEFS,
  comboFromEvent,
  formatCombo,
  useKeybindsStore,
  type KeybindId,
} from "../lib/keybinds";
import { AccountAvatar, ChangePasswordDialog, EditProfileDialog } from "../components/AccountDialogs";
import { BrandMark } from "../components/BrandMark";
import { PageHeader } from "../components/PageHeader";
import { Segmented } from "../components/Segmented";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Button } from "../components/ui/button";
import { useNavigate } from "react-router-dom";

const THEMES = [
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
] as const;
const ON_OFF = [
  { id: "on", label: "On" },
  { id: "off", label: "Off" },
] as const;

/** One settings row: what it is on the left, the control on the right. */
function Row({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <section className="grid gap-x-10 gap-y-4 py-8 sm:grid-cols-[13rem_1fr]">
      <div>
        <h2 className="text-base font-medium">{title}</h2>
        {hint && <p className="mt-1 text-sm leading-relaxed text-secondary">{hint}</p>}
      </div>
      <div className="min-w-0 space-y-4">{children}</div>
    </section>
  );
}

export default function Settings() {
  const { theme, toggle } = useTheme();
  const { font, setFont } = useFont();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const clearUnlocks = useUnlockStore((s) => s.clearAll);
  const navigate = useNavigate();
  const [reminders, setReminders] = useState(remindersPref());
  const [reminderError, setReminderError] = useState<string | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [accountNotice, setAccountNotice] = useState<string | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [sessionConfirm, setSessionConfirm] = useState<
    | { kind: "one"; id: string; current: boolean }
    | { kind: "others" }
    | null
  >(null);

  const binds = useKeybindsStore((s) => s.binds);
  const setBind = useKeybindsStore((s) => s.setBind);
  const resetDefaults = useKeybindsStore((s) => s.resetDefaults);
  const [recording, setRecording] = useState<KeybindId | null>(null);
  const [bindError, setBindError] = useState<string | null>(null);

  useEffect(() => {
    if (recording) document.body.dataset.recordingKeybind = "1";
    else delete document.body.dataset.recordingKeybind;
    return () => {
      delete document.body.dataset.recordingKeybind;
    };
  }, [recording]);

  useEffect(() => {
    if (!recording) return;

    function onKey(e: KeyboardEvent) {
      e.preventDefault();
      e.stopPropagation();

      if (e.key === "Escape") {
        setRecording(null);
        setBindError(null);
        return;
      }

      const combo = comboFromEvent(e);
      if (!combo) return;

      const result = setBind(recording!, combo);
      if (!result.ok) {
        const other = KEYBIND_DEFS.find((d) => d.id === result.conflict)?.label ?? "another action";
        setBindError(`Already used by “${other}”. Pick a different combo.`);
        return;
      }
      setBindError(null);
      setRecording(null);
    }

    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [recording, setBind]);

  async function toggleReminders() {
    setReminderError(null);
    const next = !reminders;
    const effective = await setRemindersEnabled(next);
    setReminders(effective);
    if (next && !effective) {
      setReminderError("Notifications are blocked for this site — allow them in your browser settings.");
    } else if (effective) {
      const cached =
        queryClient.getQueryData<Awaited<ReturnType<typeof fetchTasks>>>(["tasks"]) ??
        (await fetchTasks().catch(() => []));
      if (cached.length) notifyDueTasks(cached);
    }
  }

  const { data: health } = useQuery({
    queryKey: ["health"],
    queryFn: fetchHealth,
    retry: false,
    staleTime: 60_000,
  });

  const {
    data: sessions,
    refetch: refetchSessions,
    isFetching: sessionsLoading,
    error: sessionsError,
  } = useQuery({
    queryKey: ["auth-sessions"],
    queryFn: fetchAuthSessions,
    staleTime: 15_000,
  });

  function onAccountSaved(revoked: number) {
    void refetchSessions();
    setAccountNotice(
      revoked === 0
        ? "Saved. This browser stays signed in."
        : `Saved. Signed out ${revoked} other device${revoked === 1 ? "" : "s"}.`
    );
  }

  async function signOutLocal() {
    try {
      await logoutAuthSession();
    } catch {
      // ignore — still clear local state
    }
    clearUnlocks();
    disconnectSocket();
    logout();
    navigate("/login", { replace: true });
  }

  async function runSessionConfirm() {
    if (!sessionConfirm) return;
    const pending = sessionConfirm;
    setSessionConfirm(null);
    try {
      if (pending.kind === "one") {
        const res = await revokeAuthSession(pending.id);
        if (res.current) {
          clearUnlocks();
          disconnectSocket();
          logout();
          navigate("/login", { replace: true });
          return;
        }
        void refetchSessions();
      } else {
        const res = await revokeOtherAuthSessions();
        void refetchSessions();
        setSessionNotice(
          res.revoked === 0
            ? "No other devices were signed in."
            : `Signed out ${res.revoked} other device${res.revoked === 1 ? "" : "s"}.`
        );
      }
    } catch (err: any) {
      setSessionNotice(err?.response?.data?.error ?? "Couldn't sign out.");
    }
  }

  function relativeTime(iso: string) {
    const ms = Date.now() - new Date(iso).getTime();
    if (Number.isNaN(ms) || ms < 0) return "just now";
    const mins = Math.floor(ms / 60_000);
    if (mins < 1) return "just now";
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 48) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 14) return `${days}d ago`;
    return new Date(iso).toLocaleDateString();
  }

  const sessionList = sessions ?? [];
  const otherCount = sessionList.filter((s) => !s.current).length;

  return (
    <div className="page max-w-3xl animate-rise-in">
      <PageHeader title="Settings" />
      <div className="divide-y divide-border/60 border-t border-border/60">
        <Row title="Account">
          <div className="flex items-center gap-4">
            <AccountAvatar name={user?.name} size="lg" />
            <div className="min-w-0">
              <p className="truncate text-base font-medium">{user?.name}</p>
              <p className="break-all text-sm text-secondary">
                {[user?.username && `@${user.username}`, user?.email].filter(Boolean).join(" · ")}
              </p>
            </div>
          </div>
          {accountNotice && <p className="text-sm text-accent">{accountNotice}</p>}
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setProfileOpen(true)}>
              <Pencil size={16} />
              Profile
            </Button>
            <Button onClick={() => setPasswordOpen(true)}>
              <KeyRound size={16} />
              Change password
            </Button>
          </div>
          <EditProfileDialog
            open={profileOpen}
            onOpenChange={setProfileOpen}
            onSaved={({ revoked }) => onAccountSaved(revoked)}
          />
          <ChangePasswordDialog
            open={passwordOpen}
            onOpenChange={setPasswordOpen}
            onSaved={({ revoked }) => onAccountSaved(revoked)}
          />
        </Row>

        <Row title="Theme">
          <Segmented label="Theme" options={THEMES} value={theme} onChange={(next) => next !== theme && toggle()} />
        </Row>

        <Row title="Font" hint="The voice of your words on screen.">
          <select
            className="field"
            aria-label="Font"
            value={font}
            onChange={(e) => setFont(e.target.value as typeof font)}
            style={{ fontFamily: FONT_OPTIONS.find((o) => o.id === font)?.family }}
          >
            {FONT_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id} style={{ fontFamily: opt.family }}>
                {opt.label}
              </option>
            ))}
          </select>
        </Row>

        <FocusColorsSettingsSection />

        <Row title="Task reminders" hint="A nudge when something is due. Complete it from the popup, or snooze for an hour.">
          <Segmented
            label="Task reminders"
            options={ON_OFF}
            value={reminders ? "on" : "off"}
            onChange={(next) => (next === "on") !== reminders && void toggleReminders()}
          />
          {reminderError && <p className="text-sm text-danger">{reminderError}</p>}
        </Row>

        <Row title="Keyboard shortcuts" hint="Click a shortcut to rebind it. Esc cancels.">
          <ul className="divide-y divide-border/40">
            {KEYBIND_DEFS.map((def) => {
              const active = recording === def.id;
              return (
                <li key={def.id} className="flex items-center justify-between gap-4 py-2 text-sm">
                  <span className="text-sm text-secondary">{def.label}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setBindError(null);
                      setRecording(active ? null : def.id);
                    }}
                    className={
                      active
                        ? "shrink-0 rounded-md border border-accent bg-accent-soft px-2.5 py-1 text-xs text-accent font-medium animate-pulse-soft"
                        : "shrink-0 rounded-md border border-border glass-input px-2.5 py-1 text-xs text-primary font-medium hover:border-accent hover:text-accent transition-colors"
                    }
                  >
                    {active ? "Press keys…" : formatCombo(binds[def.id])}
                  </button>
                </li>
              );
            })}
          </ul>
          {bindError && <p className="text-sm text-danger">{bindError}</p>}
          <Button
            variant="ghost"
            className="-ml-3.5"
            onClick={() => {
              resetDefaults();
              setRecording(null);
              setBindError(null);
            }}
          >
            <RotateCcw size={14} /> Reset shortcuts
          </Button>
        </Row>

        <Row
          title="Devices"
          hint={`${sessionList.length} signed in. Sign out of any of them from here.`}
        >
          {sessionNotice && <p className="text-sm text-accent">{sessionNotice}</p>}
          {sessionsError ? (
            <p className="text-sm text-danger">
              Couldn&apos;t load devices. Sign in again after updating the server.
            </p>
          ) : sessionsLoading && !sessions ? (
            <p className="text-sm text-secondary">Loading…</p>
          ) : (
            <ul className="-mt-3 divide-y divide-border/40">
              {sessionList.map((s) => (
                <li key={s.id} className="flex items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-medium text-primary truncate">{s.deviceName}</span>
                      {s.current && (
                        <span className="status-chip status-chip-accent">This device</span>
                      )}
                    </div>
                    <p className="text-xs text-secondary mt-0.5">
                      Active {relativeTime(s.lastSeenAt)} · signed in {relativeTime(s.createdAt)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSessionConfirm({ kind: "one", id: s.id, current: s.current })}
                    className="shrink-0 text-sm text-danger font-medium hover:underline"
                  >
                    {s.current ? "Log out" : "Sign out"}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-2">
            {otherCount > 0 && (
              <Button onClick={() => setSessionConfirm({ kind: "others" })}>
                Sign out {otherCount} other device{otherCount === 1 ? "" : "s"}
              </Button>
            )}
            <Button onClick={() => void signOutLocal()}>Log out of this browser</Button>
          </div>
        </Row>

        <ConfirmDialog
          open={sessionConfirm !== null}
          onOpenChange={(o) => !o && setSessionConfirm(null)}
          title={
            sessionConfirm?.kind === "others"
              ? "Sign out other devices?"
              : sessionConfirm?.current
                ? "Log out of this browser?"
                : "Sign out this device?"
          }
          message={
            sessionConfirm?.kind === "others"
              ? "Every other device signed into this account will be signed out. This browser stays signed in."
              : sessionConfirm?.current
                ? "You'll need to sign in again in this browser."
                : "That device will be signed out immediately."
          }
          confirmLabel={
            sessionConfirm?.kind === "others"
              ? "Sign out others"
              : sessionConfirm?.current
                ? "Log out"
                : "Sign out"
          }
          onConfirm={() => void runSessionConfirm()}
        />

        <Row title="About" hint={APP_TAGLINE}>
          <BrandMark size="md" wordmark />
          <dl className="divide-y divide-border/40 text-sm">
            {[
              ["Version", APP_VERSION],
              ["Build", APP_BUILD],
              ["Client", APP_PLATFORM],
              [
                "Server",
                health?.ok
                  ? `${health.name ?? "Hollow"} ${health.version ?? ""}`
                  : health === undefined
                    ? "Checking…"
                    : "Unavailable",
              ],
              ["Encryption", "AES-256-GCM at rest"],
            ].map(([term, value]) => (
              <div key={term} className="flex justify-between gap-4 py-2">
                <dt className="text-secondary">{term}</dt>
                <dd className="tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-secondary">{APP_COPYRIGHT}</p>
        </Row>
      </div>
    </div>
  );
}

function FocusColorsSettingsSection() {
  const { theme } = useTheme();
  const { overrides, setCategoryColor, resetAll, isCustom } = useFocusColors();
  const [editing, setEditing] = useState<FocusCategory | null>(null);
  const [hexDraft, setHexDraft] = useState("");

  const categories = (FOCUS_MATRIX as FocusCategory[]).filter((c) => c !== ("none" as any));

  function openPicker(cat: FocusCategory) {
    const current = overrides[cat] ?? DEFAULT_FOCUS_COLORS[cat][theme];
    setHexDraft(current);
    setEditing(cat);
  }

  const activeColor = editing
    ? (normalizeHex(hexDraft) ?? overrides[editing] ?? DEFAULT_FOCUS_COLORS[editing][theme])
    : "#888";

  const hasAnyCustom = categories.some((c) => isCustom(c));

  return (
    <Row title="Focus colors" hint="The priority hues on your boards and calendar.">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {categories.map((cat) => {
          const meta = FOCUS_META[cat];
          const color = overrides[cat] ?? DEFAULT_FOCUS_COLORS[cat][theme];
          const custom = isCustom(cat);

          return (
            <button
              key={cat}
              type="button"
              onClick={() => openPicker(cat)}
              className="flex items-center gap-2.5 rounded-xl border border-border p-2.5 text-left hover:border-accent/50"
            >
              <span
                className="grid h-7 w-7 shrink-0 place-items-center rounded-lg"
                style={{ backgroundColor: color }}
              >
                {custom && <span className="h-1.5 w-1.5 rounded-full bg-white" title="Custom color" />}
              </span>
              <div className="min-w-0" title={meta.hint}>
                <p className="text-xs font-medium">{meta.label}</p>
              </div>
            </button>
          );
        })}
      </div>

      {hasAnyCustom && (
        <Button variant="ghost" className="-ml-3.5" onClick={resetAll}>
          <RotateCcw size={14} /> Reset colors
        </Button>
      )}

      {editing && (
        <Dialog open={Boolean(editing)} onOpenChange={(open) => !open && setEditing(null)}>
          <DialogContent title={`${FOCUS_META[editing].label} color (${FOCUS_META[editing].hint})`}>
            <div className="space-y-4 pt-1">
              {/* Preview swatch */}
              <div className="flex items-center gap-3 p-3 rounded-xl border border-border bg-surface-0/60">
                <div
                  className="w-10 h-10 rounded-xl border border-border shadow-sm shrink-0"
                  style={{ backgroundColor: activeColor }}
                />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-primary">{FOCUS_META[editing].label}</p>
                  <p className="text-[11px] text-secondary font-mono uppercase">{activeColor}</p>
                </div>
                {isCustom(editing) && (
                  <button
                    type="button"
                    onClick={() => {
                      setCategoryColor(editing, null);
                      setEditing(null);
                    }}
                    className="text-xs text-secondary hover:text-danger transition-colors"
                  >
                    Reset default
                  </button>
                )}
              </div>

              {/* Swatch palette */}
              <div>
                <p className="text-xs text-secondary mb-2">Preset swatches</p>
                <div className="flex flex-wrap gap-2">
                  {FOCUS_COLOR_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setHexDraft(preset)}
                      className={`w-7 h-7 rounded-lg border transition-transform hover:scale-110 ${
                        activeColor.toLowerCase() === preset.toLowerCase()
                          ? "ring-2 ring-accent scale-110 border-white"
                          : "border-border"
                      }`}
                      style={{ backgroundColor: preset }}
                    />
                  ))}
                </div>
              </div>

              {/* Hex input */}
              <div className="space-y-1.5">
                <label className="text-xs text-secondary">Hex color code</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={hexDraft}
                    onChange={(e) => setHexDraft(e.target.value)}
                    placeholder="#RRGGBB"
                    maxLength={9}
                    className="field flex-1 font-mono"
                    aria-label="Hex color"
                  />
                  <Button
                    variant="accent"
                    onClick={() => {
                      const norm = normalizeHex(hexDraft);
                      if (norm) {
                        setCategoryColor(editing, norm);
                        setEditing(null);
                      }
                    }}
                  >
                    Apply
                  </Button>
                </div>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </Row>
  );
}


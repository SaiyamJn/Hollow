import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import * as TaskManager from "expo-task-manager";
import { AppState, Platform } from "react-native";
import { setApiToken, updateTask } from "./api";
import { getSecureItem } from "./secureStorage";
import type { Task } from "./types";

const PREF_KEY = "hollow-notifications-enabled";
const FIRED_ONCE_KEY = "hollow-notif-fired-once";
const SNOOZE_KEY = "hollow-notif-snooze";
const HANDLED_RESPONSE_KEY = "hollow-notif-handled-response";
const TOKEN_KEY = "hollow-token";

const CHANNEL_ID = "reminders";
/** No hyphens/colons — Expo category IDs break otherwise. */
export const TASK_CATEGORY = "taskreminder";
export const ACTION_COMPLETE = "complete";
export const ACTION_SNOOZE = "snooze";

const ACCENT = "#0cb879";
const SNOOZE_MS = 60 * 60 * 1000;
const OVERDUE_GRACE_MS = 6 * 60 * 60 * 1000;
const FOREGROUND_HORIZON_MS = 60 * 60 * 1000;

export const BACKGROUND_NOTIFICATION_TASK = "hollow-background-notification-task";

// Dedup so Complete / Remind later is handled exactly once across foreground listener,
// getLastNotificationResponseAsync, and the headless background task.
let lastHandledResponse = "";
const inflightResponses = new Set<string>();

// Serializes syncTaskReminders so concurrent calls never cancel each other's alarms.
let syncChain: Promise<void> = Promise.resolve();

// Foreground precision timers for tasks due soon while the app is open.
const foregroundTimers = new Map<string, { timer: ReturnType<typeof setTimeout>; fireAt: number }>();

async function ensureApiToken() {
  try {
    const token = await getSecureItem(TOKEN_KEY);
    if (token) setApiToken(token);
    return Boolean(token);
  } catch {
    return false;
  }
}

export async function completeTask(taskId: string) {
  await dismissTaskNotifications(taskId);
  try {
    await ensureApiToken();
    await updateTask(taskId, { done: true });
  } catch {
    // If offline or network error, updateTask queues it for sync.
  }
}

/** Parse the response and run the right side effect once (Complete / Snooze / prompt). */
export async function handleNotificationResponse(
  response: Notifications.NotificationResponse,
  onChanged?: () => void
) {
  const presentedId = response.notification?.request?.identifier;
  const action = response.actionIdentifier ?? "";
  const isComplete =
    action === ACTION_COMPLETE ||
    action.toLowerCase().includes("complete") ||
    action.endsWith(".complete");
  const isSnooze =
    action === ACTION_SNOOZE ||
    action.toLowerCase().includes("snooze") ||
    action.toLowerCase().includes("remind") ||
    action.endsWith(".snooze");

  if (presentedId) {
    try {
      await Notifications.dismissNotificationAsync(presentedId);
    } catch {
      // ignore
    }
  }

  const key = `${presentedId}:${action}:${response.notification?.date ?? ""}`;
  if (inflightResponses.has(key) || (lastHandledResponse && lastHandledResponse === key)) {
    return;
  }
  inflightResponses.add(key);

  try {
    const storedLast = (await AsyncStorage.getItem(HANDLED_RESPONSE_KEY)) ?? "";
    if (storedLast === key) return;

    const prompt = promptFromNotification(
      response.notification?.request?.content as any,
      presentedId
    );
    const effectiveTaskId =
      prompt?.taskId ?? (presentedId ? presentedId.replace(/^hollowtask_/, "") : null);

    if (effectiveTaskId) {
      await dismissTaskNotifications(effectiveTaskId, presentedId);
    }

    if (isComplete) {
      if (effectiveTaskId) await completeTask(effectiveTaskId);
      lastHandledResponse = key;
      await AsyncStorage.setItem(HANDLED_RESPONSE_KEY, key);
      emitTaskChange();
      onChanged?.();
      return;
    }

    if (isSnooze) {
      if (effectiveTaskId) {
        await snoozeTaskReminder(
          effectiveTaskId,
          prompt?.title ?? "Task",
          prompt?.kind ?? "reminder"
        );
      }
      lastHandledResponse = key;
      await AsyncStorage.setItem(HANDLED_RESPONSE_KEY, key);
      emitTaskChange();
      onChanged?.();
      return;
    }

    if (prompt) {
      emitReminderPrompt(prompt);
    }
  } finally {
    inflightResponses.delete(key);
    void Notifications.clearLastNotificationResponseAsync().catch(() => undefined);
  }
}

TaskManager.defineTask<Notifications.NotificationTaskPayload>(
  BACKGROUND_NOTIFICATION_TASK,
  async ({ data, error }) => {
    if (error || !data) return;
    let response: Notifications.NotificationResponse | null = null;
    if ("actionIdentifier" in data) {
      response = data as unknown as Notifications.NotificationResponse;
    } else if (
      "notification" in data &&
      data.notification &&
      "actionIdentifier" in (data.notification as any)
    ) {
      response = data.notification as unknown as Notifications.NotificationResponse;
    }
    if (response) {
      await handleNotificationResponse(response);
    }
  }
);
void Notifications.registerTaskAsync(BACKGROUND_NOTIFICATION_TASK).catch(() => undefined);

export type ReminderPrompt = {
  taskId: string;
  title: string;
  kind: "due" | "overdue" | "reminder";
};

type PromptListener = (prompt: ReminderPrompt) => void;
type ClearListener = (taskId: string) => void;
type TaskChangeListener = () => void;

let promptListener: PromptListener | null = null;
let clearListener: ClearListener | null = null;
const taskChangeListeners = new Set<TaskChangeListener>();
const pendingPrompts = new Map<string, ReminderPrompt>();

export function subscribeReminderPrompt(listener: PromptListener) {
  promptListener = listener;
  for (const next of pendingPrompts.values()) {
    listener(next);
  }
  pendingPrompts.clear();
  return () => {
    if (promptListener === listener) promptListener = null;
  };
}

export function subscribeReminderClear(listener: ClearListener) {
  clearListener = listener;
  return () => {
    if (clearListener === listener) clearListener = null;
  };
}

export function subscribeTaskChange(listener: TaskChangeListener) {
  taskChangeListeners.add(listener);
  return () => {
    taskChangeListeners.delete(listener);
  };
}

export function emitTaskChange() {
  taskChangeListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore
    }
  });
}

export function emitReminderPrompt(prompt: ReminderPrompt) {
  if (promptListener) {
    promptListener(prompt);
  } else {
    pendingPrompts.set(prompt.taskId, prompt);
  }
}

export function notificationIdForTask(taskId: string) {
  return `hollowtask_${taskId}`;
}

let boundNotificationResponse = false;
let latestTasksCache: Task[] | null = null;

async function isTaskDoneFast(taskId: string): Promise<boolean> {
  if (latestTasksCache) {
    const found = latestTasksCache.find((t) => t.id === taskId);
    if (found) return Boolean(found.done || found.deletedAt);
  }
  try {
    await ensureApiToken();
    const { fetchTask } = await import("./api");
    const task = await Promise.race([
      fetchTask(taskId),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 2500)),
    ]);
    return Boolean(task.done || task.deletedAt);
  } catch (err: any) {
    if (err?.response?.status === 404) return true;
    return false;
  }
}

async function handleIncomingNotification(notification: Notifications.Notification) {
  try {
    const rawId = notification.request.identifier;
    const taskId =
      (notification.request.content.data as any)?.taskId || rawId.replace(/^hollowtask_/, "");
    if (taskId) {
      const isDone = await isTaskDoneFast(taskId);
      if (isDone) {
        await dismissTaskNotifications(taskId, rawId);
        return {
          shouldShowAlert: false,
          shouldShowBanner: false,
          shouldShowList: false,
          shouldPlaySound: false,
          shouldSetBadge: false,
        };
      }
      // Record that this notification fired so a concurrent foreground sweep won't duplicate it.
      const fireKey = (notification.request.content.data as any)?.fireKey as string | undefined;
      if (fireKey) {
        const fired = await getFiredOnce();
        if (!fired.has(fireKey)) {
          fired.add(fireKey);
          await setFiredOnce(fired);
        }
      }
    }
  } catch {
    // fall through to show
  }
  return {
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    priority: Notifications.AndroidNotificationPriority.MAX,
  };
}

Notifications.setNotificationHandler({
  handleNotification: handleIncomingNotification,
});

async function ensureChannelAndCategory() {
  await registerTaskCategory();
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: "Task reminders",
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      sound: "default",
      enableVibrate: true,
      showBadge: true,
      lightColor: ACCENT,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
  }
}

export async function initNotifications() {
  Notifications.setNotificationHandler({
    handleNotification: handleIncomingNotification,
  });
  await ensureChannelAndCategory();
  if (!boundNotificationResponse) {
    boundNotificationResponse = true;
    Notifications.addNotificationResponseReceivedListener((response) => {
      void handleNotificationResponse(response);
    });
    void Notifications.registerTaskAsync(BACKGROUND_NOTIFICATION_TASK).catch(() => undefined);
  }
  void ensureNotificationPermissions();
}

async function registerTaskCategory() {
  await Notifications.setNotificationCategoryAsync(TASK_CATEGORY, [
    {
      identifier: ACTION_COMPLETE,
      buttonTitle: "Complete",
      options: { opensAppToForeground: false },
    },
    {
      identifier: ACTION_SNOOZE,
      buttonTitle: "Remind later",
      options: { opensAppToForeground: false },
    },
  ]);
}

/** Check if notifications are enabled, falling back to OS permission state if preference is unset. */
export async function getNotificationsEnabled(): Promise<boolean> {
  const pref = await AsyncStorage.getItem(PREF_KEY);
  if (pref === "false") return false;
  if (pref === "true") {
    try {
      const { status } = await Notifications.getPermissionsAsync();
      return status === "granted";
    } catch {
      return true;
    }
  }
  try {
    const { status } = await Notifications.getPermissionsAsync();
    if (status === "granted") {
      await AsyncStorage.setItem(PREF_KEY, "true");
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}

/** Ensure notification permissions are requested on first use if not explicitly disabled. */
export async function ensureNotificationPermissions(): Promise<boolean> {
  const pref = await AsyncStorage.getItem(PREF_KEY);
  if (pref === "false") return false;

  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.status === "granted") {
      await AsyncStorage.setItem(PREF_KEY, "true");
      return true;
    }
    if (current.canAskAgain || current.status === "undetermined") {
      const req = await Notifications.requestPermissionsAsync({
        ios: { allowAlert: true, allowBadge: true, allowSound: true },
        android: {},
      });
      const granted = req.status === "granted";
      await AsyncStorage.setItem(PREF_KEY, granted ? "true" : "false");
      if (granted) await ensureChannelAndCategory();
      return granted;
    }
  } catch {
    // ignore
  }
  return false;
}

/** Returns the effective state (false if the OS permission was denied). */
export async function setNotificationsEnabled(enabled: boolean): Promise<boolean> {
  if (!enabled) {
    await AsyncStorage.setItem(PREF_KEY, "false");
    clearAllForegroundTimers();
    await Notifications.cancelAllScheduledNotificationsAsync();
    await Notifications.dismissAllNotificationsAsync();
    return false;
  }
  const current = await Notifications.getPermissionsAsync();
  let status = current.status;
  if (status !== "granted") {
    const req = await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowBadge: true, allowSound: true },
      android: {},
    });
    status = req.status;
  }
  const granted = status === "granted";
  await AsyncStorage.setItem(PREF_KEY, granted ? "true" : "false");
  if (!granted) {
    clearAllForegroundTimers();
    await Notifications.cancelAllScheduledNotificationsAsync();
  } else {
    await ensureChannelAndCategory();
  }
  return granted;
}

export async function clearAllScheduledReminders() {
  clearAllForegroundTimers();
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
    await Notifications.dismissAllNotificationsAsync();
  } catch {
    // ignore
  }
}

async function getFiredOnce(): Promise<Set<string>> {
  try {
    const raw = await AsyncStorage.getItem(FIRED_ONCE_KEY);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

async function setFiredOnce(ids: Set<string>) {
  await AsyncStorage.setItem(FIRED_ONCE_KEY, JSON.stringify([...ids].slice(-400)));
}

async function getSnoozes(): Promise<Record<string, number>> {
  try {
    const raw = await AsyncStorage.getItem(SNOOZE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
}

async function setSnoozes(map: Record<string, number>) {
  await AsyncStorage.setItem(SNOOZE_KEY, JSON.stringify(map));
}

/** If due is midnight (date-only), remind at 9:00 local that day. */
function reminderDate(due: Date): Date {
  const d = new Date(due);
  if (d.getHours() === 0 && d.getMinutes() === 0 && d.getSeconds() === 0) {
    d.setHours(9, 0, 0, 0);
  }
  return d;
}

function contentFor(
  kind: ReminderPrompt["kind"],
  title: string,
  taskId: string,
  fireKey: string
): Notifications.NotificationContentInput {
  const heading = kind === "overdue" ? "Task overdue" : kind === "due" ? "Task due" : "Task reminder";
  return {
    title: heading,
    subtitle: "Hollow",
    body: title,
    data: { taskId, kind, title, fireKey },
    sound: "default",
    categoryIdentifier: TASK_CATEGORY,
    color: ACCENT,
    autoDismiss: true,
    vibrate: [0, 250, 250, 250],
    priority: Notifications.AndroidNotificationPriority.MAX,
    ...(Platform.OS === "android" ? { channelId: CHANNEL_ID } : {}),
    ...(Platform.OS === "ios" ? { interruptionLevel: "timeSensitive" as const } : {}),
  };
}

function clearForegroundTimer(taskId: string) {
  const cur = foregroundTimers.get(taskId);
  if (cur) {
    clearTimeout(cur.timer);
    foregroundTimers.delete(taskId);
  }
}

function clearAllForegroundTimers() {
  for (const entry of foregroundTimers.values()) {
    clearTimeout(entry.timer);
  }
  foregroundTimers.clear();
}

function scheduleForegroundFallback(
  fireAtMs: number,
  kind: ReminderPrompt["kind"],
  title: string,
  taskId: string,
  fireKey: string
) {
  if (AppState.currentState !== "active") return;
  const delay = fireAtMs - Date.now();
  if (delay < 0 || delay > FOREGROUND_HORIZON_MS) return;
  const existing = foregroundTimers.get(taskId);
  if (existing && Math.abs(existing.fireAt - fireAtMs) < 1000) return;
  if (existing) clearTimeout(existing.timer);

  const timer = setTimeout(async () => {
    foregroundTimers.delete(taskId);
    if (AppState.currentState !== "active") return;
    const isDone = await isTaskDoneFast(taskId);
    if (isDone) return;
    const fired = await getFiredOnce();
    if (fired.has(fireKey)) return;
    fired.add(fireKey);
    await setFiredOnce(fired);
    emitReminderPrompt({ taskId, title, kind });
  }, Math.max(250, delay));
  foregroundTimers.set(taskId, { timer, fireAt: fireAtMs });
}

async function scheduleAt(
  date: Date,
  kind: ReminderPrompt["kind"],
  title: string,
  taskId: string,
  fireKey: string
) {
  try {
    const ms = date.getTime() - Date.now();
    // Expo's DateTrigger drops dates <= now on native side, so anything due within
    // the next 3s (or slightly past) uses immediate/short-interval delivery.
    if (ms <= 3000) {
      await Notifications.scheduleNotificationAsync({
        identifier: notificationIdForTask(taskId),
        content: contentFor(kind, title, taskId, fireKey),
        trigger:
          ms <= 500
            ? null
            : {
                type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
                seconds: Math.max(2, Math.ceil(ms / 1000)),
                repeats: false,
                ...(Platform.OS === "android" ? { channelId: CHANNEL_ID } : {}),
              },
      });
      return;
    }

    await Notifications.scheduleNotificationAsync({
      identifier: notificationIdForTask(taskId),
      content: contentFor(kind, title, taskId, fireKey),
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date,
        ...(Platform.OS === "android" ? { channelId: CHANNEL_ID } : {}),
      },
    });
  } catch (err) {
    console.warn("Failed to schedule notification at date", err);
  }
}

export async function dismissTaskNotifications(taskId: string, extraIdentifier?: string) {
  if (!taskId) return;
  clearForegroundTimer(taskId);
  pendingPrompts.delete(taskId);
  const id = notificationIdForTask(taskId);
  try {
    await Notifications.cancelScheduledNotificationAsync(id);
  } catch {
    // none scheduled
  }
  try {
    await Notifications.dismissNotificationAsync(id);
  } catch {
    // not in tray
  }
  if (extraIdentifier && extraIdentifier !== id) {
    try {
      await Notifications.dismissNotificationAsync(extraIdentifier);
    } catch {
      // not in tray
    }
  }
  clearListener?.(taskId);
}

export async function snoozeTaskReminder(
  taskId: string,
  title: string,
  kind: ReminderPrompt["kind"] = "reminder"
) {
  const until = Date.now() + SNOOZE_MS;
  const snoozes = await getSnoozes();
  snoozes[taskId] = until;
  await setSnoozes(snoozes);
  const fireKey = `${taskId}:snooze:${until}`;
  await dismissTaskNotifications(taskId);
  await ensureChannelAndCategory();
  await scheduleAt(new Date(until), kind, title, taskId, fireKey);
  scheduleForegroundFallback(until, kind, title, taskId, fireKey);
}

function triggerTimestamp(req: Notifications.NotificationRequest): number | null {
  const trig = req.trigger as any;
  if (!trig || typeof trig !== "object") return null;
  if (typeof trig.value === "number") return trig.value;
  if (typeof trig.timestamp === "number") return trig.timestamp;
  if (trig.date instanceof Date) return trig.date.getTime();
  if (typeof trig.date === "number") return trig.date;
  return null;
}

/**
 * Rebuild local reminders from the task list (serialized + diffed so existing alarms
 * aren't cancelled on every refetch, and newly-due tasks within 6h are caught up).
 */
export function syncTaskReminders(tasks: Task[] | undefined): Promise<void> {
  latestTasksCache = tasks ?? latestTasksCache;
  syncChain = syncChain
    .then(() => runSyncTaskReminders(tasks ?? latestTasksCache ?? undefined))
    .catch((err) => {
      console.warn("Failed to sync task reminders", err);
    });
  return syncChain;
}

async function runSyncTaskReminders(tasks: Task[] | undefined) {
  if (!tasks) return;

  let enabled = await getNotificationsEnabled();
  if (!enabled) {
    const pref = await AsyncStorage.getItem(PREF_KEY);
    if (pref !== "false") {
      enabled = await ensureNotificationPermissions();
    }
  }
  if (!enabled) return;

  await ensureChannelAndCategory();

  const now = Date.now();
  const snoozes = await getSnoozes();
  const fired = await getFiredOnce();
  let firedChanged = false;

  const open = tasks.filter((t) => !t.parentTaskId && !t.done && !t.deletedAt);
  const openIds = new Set(open.map((t) => t.id));

  for (const id of Object.keys(snoozes)) {
    if (!openIds.has(id)) delete snoozes[id];
  }

  // Compute desired future / catch-up reminders.
  const desired = new Map<
    string,
    {
      taskId: string;
      fireAt: number;
      kind: ReminderPrompt["kind"];
      title: string;
      fireKey: string;
      immediate: boolean;
    }
  >();

  for (const task of open) {
    const snoozeUntil = snoozes[task.id];
    if (snoozeUntil && snoozeUntil > now) {
      const notifId = notificationIdForTask(task.id);
      const fireKey = `${task.id}:snooze:${snoozeUntil}`;
      desired.set(notifId, {
        taskId: task.id,
        fireAt: snoozeUntil,
        kind: "reminder",
        title: task.title,
        fireKey,
        immediate: false,
      });
      continue;
    }
    const hadExpiredSnooze = Boolean(snoozeUntil);
    if (snoozeUntil) delete snoozes[task.id];

    if (!task.dueAt) continue;
    const due = reminderDate(new Date(task.dueAt));
    const dueMs = due.getTime();
    if (Number.isNaN(dueMs)) continue;

    const notifId = notificationIdForTask(task.id);
    const fireKey = `${task.id}:${dueMs}`;

    if (dueMs > now) {
      desired.set(notifId, {
        taskId: task.id,
        fireAt: dueMs,
        kind: "due",
        title: task.title,
        fireKey,
        immediate: false,
      });
      continue;
    }

    // Due recently (within 6h grace window) or snooze just elapsed while app was closed.
    if (now - dueMs <= OVERDUE_GRACE_MS || hadExpiredSnooze) {
      if (!fired.has(fireKey) || hadExpiredSnooze) {
        const kind: ReminderPrompt["kind"] = now - dueMs > 60_000 ? "overdue" : "due";
        desired.set(notifId, {
          taskId: task.id,
          fireAt: now,
          kind,
          title: task.title,
          fireKey,
          immediate: true,
        });
      }
    }
  }

  // Diff against already-scheduled OS notifications so valid alarms stay intact.
  const existing = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
  const existingById = new Map<string, Notifications.NotificationRequest>();
  for (const req of existing) {
    existingById.set(req.identifier, req);
    if (!desired.has(req.identifier)) {
      await Notifications.cancelScheduledNotificationAsync(req.identifier).catch(() => undefined);
    }
  }

  // Clear stale foreground timers for tasks no longer scheduled.
  for (const taskId of [...foregroundTimers.keys()]) {
    const entry = desired.get(notificationIdForTask(taskId));
    if (!entry) clearForegroundTimer(taskId);
  }

  for (const [notifId, target] of desired.entries()) {
    if (target.immediate) {
      fired.add(target.fireKey);
      firedChanged = true;
      if (AppState.currentState === "active") {
        emitReminderPrompt({ taskId: target.taskId, title: target.title, kind: target.kind });
      }
      await scheduleAt(new Date(now + 1000), target.kind, target.title, target.taskId, target.fireKey);
      continue;
    }

    const prev = existingById.get(notifId);
    const prevData = (prev?.content?.data ?? {}) as Record<string, unknown>;
    const prevTs = prev ? triggerTimestamp(prev) : null;
    const sameTarget =
      prev &&
      prevData.fireKey === target.fireKey &&
      prev.content?.body === target.title &&
      prevTs !== null &&
      Math.abs(prevTs - target.fireAt) < 2000;

    if (!sameTarget) {
      await scheduleAt(
        new Date(target.fireAt),
        target.kind,
        target.title,
        target.taskId,
        target.fireKey
      );
    }

    scheduleForegroundFallback(
      target.fireAt,
      target.kind,
      target.title,
      target.taskId,
      target.fireKey
    );
  }

  await setSnoozes(snoozes);
  if (firedChanged) await setFiredOnce(fired);
}

export function promptFromNotification(
  content:
    | {
        title?: string | null;
        body?: string | null;
        data?: Record<string, unknown> | string;
        dataString?: string;
      }
    | undefined
    | null,
  identifier?: string
): ReminderPrompt | null {
  if (!content && !identifier) return null;

  let data: Record<string, unknown> = {};
  if (content?.data && typeof content.data === "object") {
    data = content.data as Record<string, unknown>;
  } else if (typeof content?.data === "string") {
    try {
      data = JSON.parse(content.data);
    } catch {
      // ignore
    }
  }

  if (!data.taskId && content?.dataString && typeof content.dataString === "string") {
    try {
      const parsed = JSON.parse(content.dataString);
      if (parsed && typeof parsed === "object") {
        data = { ...data, ...parsed };
      }
    } catch {
      // ignore
    }
  }

  let taskId = typeof data.taskId === "string" ? data.taskId : null;
  if (!taskId && identifier) {
    const match = identifier.match(/^hollowtask_(.+)$/);
    if (match) taskId = match[1];
  }
  if (!taskId) return null;

  const kind: ReminderPrompt["kind"] =
    data.kind === "due" || data.kind === "overdue" || data.kind === "reminder"
      ? data.kind
      : "reminder";
  const title =
    (typeof data.title === "string" && data.title) || content?.body || content?.title || "Task";
  return { taskId, title, kind };
}

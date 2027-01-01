import * as BackgroundTask from "expo-background-task";
import * as Notifications from "expo-notifications";
import * as TaskManager from "expo-task-manager";
import { AppState, Linking, Platform } from "react-native";
import type { DueTask, ReminderSettings } from "../../frontend/src/native/protocol";
import { ask } from "./server";
import { dropUnsent, get, load, read, REMIND, session, set, setUnsent, SNOOZED, unsent } from "./storage";

// Reminders for due tasks. The phone shows them by itself, so they also come
// while Hollow is closed. index.ts loads this file first: Android starts it
// without the app when a notification's button is pressed.

const CHANNEL = "reminders";
const CATEGORY = "taskreminder";
const COMPLETE = "complete";
const SNOOZE = "snooze";
const HOUR = 60 * 60_000;
/** An iPhone keeps 64 notifications waiting. Later ones get their turn once these are through. */
const AT_ONCE = 60;

interface Reminder {
  id: string;
  title: string;
  body: string;
  at: number;
}

const nameOf = (taskId: string) => `hollowtask_${taskId}`;
const taskOf = (name: string) => /^hollowtask_(.+)$/.exec(name)?.[1];

function reminderOf({ id, title, dueAt }: DueTask, snoozedUntil = 0): Reminder {
  const due = new Date(dueAt);
  // Days without a time are at midnight. Nobody wants to be woken for them.
  const allDay = due.getHours() + due.getMinutes() + due.getSeconds() === 0;
  const at = Math.max(allDay ? new Date(due).setHours(9) : due.getTime(), snoozedUntil);
  const later = new Date(at).toDateString() !== due.toDateString();
  const day = later ? due.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) : "";
  const time = allDay ? "" : due.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return { id, title, at, body: `Due ${[day, time].filter(Boolean).join(", ") || "today"}` };
}

// ── What is waiting ──

/** One piece of work after the other, so that none undoes another's. */
let working = Promise.resolve();
const queue = (work: () => Promise<unknown>) =>
  (working = working.then(work).then(
    () => undefined,
    (err) => console.warn("Reminders", err),
  ));

const keyOf = ({ at, title, body }: Reminder) => `${at} ${title} ${body}`;
const schedule = (reminder: Reminder) =>
  Notifications.scheduleNotificationAsync({
    identifier: nameOf(reminder.id),
    content: {
      title: reminder.title,
      body: reminder.body,
      sound: "default",
      categoryIdentifier: CATEGORY,
      data: { key: keyOf(reminder) },
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: reminder.at, channelId: CHANNEL },
  });

/** Every open task with a date, as last heard. */
let due: DueTask[] = [];

async function plan() {
  const now = Date.now();
  const snoozed = read<Record<string, number>>(SNOOZED, {});
  // Completed from a notification, but the server doesn't know yet.
  const done = new Set(
    unsent()
      .filter(isCompletion)
      .map(({ url }) => url),
  );
  const all = (await isOn())
    ? due.filter(({ id }) => !done.has(urlOf(id))).map((task) => reminderOf(task, snoozed[task.id]))
    : [];

  const next = all.filter(({ at }) => at > now).sort((a, b) => a.at - b.at);
  const missing = new Map(next.slice(0, AT_ONCE).map((reminder) => [nameOf(reminder.id), reminder]));
  for (const { identifier, content } of await Notifications.getAllScheduledNotificationsAsync()) {
    const wanted = missing.get(identifier);
    if (wanted && content.data?.key === keyOf(wanted)) missing.delete(identifier);
    else await Notifications.cancelScheduledNotificationAsync(identifier);
  }
  for (const reminder of missing.values()) await schedule(reminder);

  // Still on the screen, but completed, deleted or moved meanwhile
  const late = new Set(all.filter(({ at }) => at <= now).map(({ id }) => nameOf(id)));
  for (const { request } of await Notifications.getPresentedNotificationsAsync()) {
    const { identifier } = request;
    if (taskOf(identifier) && !late.has(identifier)) await Notifications.dismissNotificationAsync(identifier);
  }
}

/** The page or the server says what is due. */
export async function setDue(tasks: DueTask[]) {
  due = tasks;
  // Asked once, when there is something to remind of, and not when Hollow is first opened.
  if (!get(REMIND) && AppState.currentState === "active" && due.some((task) => reminderOf(task).at > Date.now())) {
    await set(REMIND, "true");
    await allow();
  }
  await queue(plan);
}

const snooze = (reminder: Reminder) => {
  const waiting = Object.entries(read<Record<string, number>>(SNOOZED, {})).filter(([, until]) => until > Date.now());
  void set(SNOOZED, JSON.stringify({ ...Object.fromEntries(waiting), [reminder.id]: reminder.at }));
  return queue(async () => {
    await Notifications.dismissNotificationAsync(nameOf(reminder.id));
    if (await isOn()) await schedule(reminder);
  });
};
export const snoozeTask = (task: DueTask) => snooze(reminderOf(task, Date.now() + HOUR));

// ── Permission ──

const allowed = async () => (await Notifications.getPermissionsAsync()).granted;
const isOn = async () => get(REMIND) !== "false" && (await allowed());
export const settings = async (): Promise<ReminderSettings> => ({ enabled: get(REMIND) !== "false", allowed: await allowed() });

/** After being refused, phones don't ask again. Then only their settings help. */
async function allow(openSettings = false) {
  const { granted, canAskAgain } = await Notifications.getPermissionsAsync();
  if (granted) return;
  if (canAskAgain) await Notifications.requestPermissionsAsync();
  else if (openSettings) await Linking.openSettings();
}

export async function remind(on: boolean) {
  await set(REMIND, String(on));
  if (on) await allow(true);
  await queue(plan);
}

// ── Without the page ──

const urlOf = (taskId: string) => `/tasks/${taskId}`;
const isCompletion = ({ url, body }: { url: string; body?: unknown }) =>
  url.startsWith("/tasks/") && (body as { done?: boolean } | undefined)?.done === true;

/** Send what was completed, and hear from the server what is due. */
async function refresh() {
  await load();
  if (!session().token) return;
  for (const request of unsent().filter(isCompletion)) {
    const { status } = await ask(request.method, request.url, request.body);
    if (status === 401 || status === 429 || status >= 500) return;
    await dropUnsent(request);
  }
  const answer = await ask("GET", "/tasks");
  if (!answer.ok) return;
  type Task = DueTask & { done: boolean; subtasks?: Task[] };
  const tasks = ((await answer.json()) as Task[]).flatMap((task) => [task, ...(task.subtasks ?? [])]);
  await setDue(tasks.filter(({ done, dueAt }) => !done && dueAt).map(({ id, title, dueAt }) => ({ id, title, dueAt })));
}

async function complete(id: string) {
  void setUnsent([...unsent(), { method: "PATCH", url: urlOf(id), body: { done: true } }]);
  await queue(() => Notifications.dismissNotificationAsync(nameOf(id)));
  // Without a connection it waits for the page. With one, a repeating task brings its next date.
  await refresh().catch(() => undefined);
}

// ── Answers ──

/** The reminder that was tapped, until the page has shown it. */
let tapped: string | undefined;
let onTap = () => {};
export const whenTapped = (listener: () => void) => void (onTap = listener);
export function takeTapped() {
  const id = tapped;
  tapped = undefined;
  return id;
}

const answered = new Set<string>();

/** Android tells both the app and the task below, because the app may not be running. */
async function answer({ actionIdentifier: action, notification }: Notifications.NotificationResponse) {
  const { identifier, content } = notification.request;
  const id = taskOf(identifier);
  const key = `${identifier} ${notification.date} ${action}`;
  if (!id || answered.has(key)) return;
  answered.add(key);
  await load();
  if (action === COMPLETE) return complete(id);
  if (action === SNOOZE) return snooze({ id, title: content.title ?? "Task", body: content.body ?? "", at: Date.now() + HOUR });
  tapped = id;
  onTap();
}

const ANSWER_TASK = "hollow-background-notification-task";
TaskManager.defineTask<Notifications.NotificationTaskPayload>(ANSWER_TASK, async ({ data }) => {
  if (data && "actionIdentifier" in data) await answer(data);
});

const REFRESH_TASK = "hollow-refresh";
TaskManager.defineTask(REFRESH_TASK, async () => {
  try {
    await refresh();
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

/** What the phone has to know before the first reminder. */
async function prepare() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
  Notifications.addNotificationResponseReceivedListener((response) => void answer(response));
  const last = Notifications.getLastNotificationResponse();
  if (last) void answer(last);

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: "Task reminders",
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
    });
  }
  const options = { opensAppToForeground: false };
  await Notifications.setNotificationCategoryAsync(CATEGORY, [
    { identifier: COMPLETE, buttonTitle: "Complete", options },
    { identifier: SNOOZE, buttonTitle: "In an hour", options },
  ]);
  await Notifications.registerTaskAsync(ANSWER_TASK);
  await BackgroundTask.registerTaskAsync(REFRESH_TASK, { minimumInterval: 30 });
}
// Hollow starts even if the phone refuses any of it.
void prepare().catch((err) => console.warn("Reminders", err));

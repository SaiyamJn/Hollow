// What the phone app (mobile/) and the interface inside it tell each other.
// Both sides import these types.

/** Put into the page before it starts, as `window.hollowBoot`. */
export interface Boot {
  /** Where the API is, like "http://192.168.1.5/api". */
  api: string;
  session: Session;
  /** What localStorage holds in a browser: settings and unsent edits. */
  stored: Record<string, string>;
  device: { deviceId: string; deviceName: string; platform: string; client: "hollow-mobile" };
  version: string;
  /** The screen to open on. */
  path: string;
  insets: Insets;
  /** The phone's text size, 1 being normal. */
  fontScale: number;
  reminders: ReminderSettings;
  unsent: UnsentRequest[];
}

/** After being signed out the user is still known, so their unsent edits wait for them. */
export interface Session {
  token: string | null;
  user: unknown;
}

/** Parts of the screen under the phone's own bars. */
export interface Insets {
  top: number;
  bottom: number;
  /** The on-screen keyboard is up. The page ends above it. */
  keyboard: boolean;
}

export interface ReminderSettings {
  enabled: boolean;
  /** The phone lets Hollow send notifications. */
  allowed: boolean;
}

export interface DueTask {
  id: string;
  title: string;
  dueAt: string;
}

/** Something done outside the interface, like completing a task from its notification, without a connection. */
export interface UnsentRequest {
  method: string;
  url: string;
  body?: unknown;
  headers?: Record<string, string>;
}

export type ToApp =
  /** The first screen is there. */
  | { type: "ready" }
  /** The screen that is open now. */
  | { type: "at"; path: string }
  /** Signed in, changed or signed out. */
  | { type: "session"; session: Session }
  /** Keep a value of localStorage. Null removes it. */
  | { type: "store"; key: string; value: string | null }
  /** Start the page again from nothing. */
  | { type: "restart"; path: string }
  /** Back was pressed on the first screen. */
  | { type: "exit" }
  /** The colour around the page. */
  | { type: "paint"; dark: boolean; color: string }
  | { type: "open"; url: string }
  | { type: "share"; name: string; mime: string; text: string }
  | { type: "print"; html: string }
  /** A short tap in the hand. */
  | { type: "tick" }
  /** Every open task with a date, to remind of. */
  | { type: "due"; tasks: DueTask[] }
  | { type: "remind"; on: boolean }
  | { type: "snooze"; task: DueTask }
  /** Use the server at this address. Answered with `server`, or by starting again there. */
  | { type: "server"; address: string }
  /** This needn't be kept any longer. */
  | { type: "sent"; request: UnsentRequest };

export type ToPage =
  | { type: "back" }
  | { type: "insets"; insets: Insets }
  | { type: "reminders"; reminders: ReminderSettings }
  /** A reminder was tapped. */
  | { type: "reminder"; taskId: string }
  | { type: "unsent"; requests: UnsentRequest[] }
  /** Why the address didn't work. */
  | { type: "server"; error: string };

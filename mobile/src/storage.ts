import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import type { Session, UnsentRequest } from "../../frontend/src/native/protocol";

// Everything Hollow keeps on this phone, read once and then held in memory.
// Changes count at once and are written in the background. The token belongs in
// the phone's keystore, the rest in ordinary storage.

const TOKEN = "hollow-token";
const USER = "hollow-user";
const UNSENT = "hollow-offline-queue";
export const SERVER = "hollow-server";
export const PLACE = "hollow-place";
export const REMIND = "hollow-notifications-enabled";
export const SNOOZED = "hollow-notif-snooze";
/** Only the app itself uses these. The page inside it doesn't get to see them. */
const OURS = [TOKEN, USER, UNSENT, SERVER, PLACE, REMIND, SNOOZED];
/** Left behind by versions before 2. */
const OLD = ["hollow-nav-memory", "hollow-notif-fired-once", "hollow-notif-handled-response"];

const entries: Record<string, string> = {};
export const get = (key: string): string | undefined => entries[key];

export function read<T>(key: string, fallback: T): T {
  try {
    return key in entries ? (JSON.parse(entries[key]) as T) : fallback;
  } catch {
    return fallback;
  }
}

export async function set(key: string, value: string | null) {
  if (value === null) delete entries[key];
  else entries[key] = value;
  try {
    await (value === null ? AsyncStorage.removeItem(key) : AsyncStorage.setItem(key, value));
  } catch (err) {
    console.warn(`Couldn't keep ${key}`, err);
  }
}

/** What the page would find in a browser's localStorage. */
export const pageEntries = () => Object.fromEntries(Object.entries(entries).filter(([key]) => !OURS.includes(key)));

let loading: Promise<void> | undefined;
export const load = () => (loading ??= loadAll());

async function loadAll() {
  await AsyncStorage.multiRemove(OLD).catch(() => undefined);
  const keys = await AsyncStorage.getAllKeys().catch(() => []);
  // One by one: an entry that can't be read back mustn't keep Hollow from starting.
  const values = await Promise.all(keys.map((key) => AsyncStorage.getItem(key).catch(() => null)));
  keys.forEach((key, i) => values[i] !== null && (entries[key] = values[i]));
  const safe = await SecureStore.getItemAsync(TOKEN).catch(() => null);
  current = { token: safe || get(TOKEN) || null, user: read(USER, null) };
  // Earlier versions kept a readable copy of the token as well.
  if (get(TOKEN)) void keepToken(current.token);
}

// ── The account ──

let current: Session = { token: null, user: null };
export const session = () => current;

export async function setSession(next: Session) {
  current = next;
  await Promise.all([set(USER, next.user ? JSON.stringify(next.user) : null), keepToken(next.token)]);
}

async function keepToken(token: string | null) {
  if (!token) {
    await SecureStore.deleteItemAsync(TOKEN).catch(() => undefined);
    return set(TOKEN, null);
  }
  try {
    // Tasks can be completed from the lock screen, and that needs the token.
    await SecureStore.setItemAsync(TOKEN, token, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK });
    if ((await SecureStore.getItemAsync(TOKEN)) !== token) throw new Error("The keystore lost it");
    await set(TOKEN, null);
  } catch {
    // Some phones have a broken keystore. Having to sign in at every start would be worse than this.
    await set(TOKEN, token);
  }
}

// ── Requests that wait for a connection ──

export const unsent = () => read<UnsentRequest[]>(UNSENT, []);
export const setUnsent = (requests: UnsentRequest[]) => set(UNSENT, requests.length ? JSON.stringify(requests) : null);

export function dropUnsent(request: UnsentRequest) {
  const waiting = unsent();
  const at = waiting.findIndex((other) => JSON.stringify(other) === JSON.stringify(request));
  return setUnsent(waiting.filter((_, i) => i !== at));
}

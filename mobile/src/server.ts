import Constants from "expo-constants";
import { Platform } from "react-native";
import type { Boot } from "../../frontend/src/native/protocol";
import { get, SERVER, session, set } from "./storage";

/** Where the API is, like "http://192.168.1.5/api". Chosen at the sign-in, or built in (app.config.js). */
export const api = (): string => get(SERVER) ?? Constants.expoConfig?.extra?.apiUrl;
/** The page inside the app counts as coming from here. */
export const origin = () => api().split("/").slice(0, 3).join("/");

async function request(url: string, { wait = 15_000, ...init }: RequestInit & { wait?: number } = {}) {
  const limit = new AbortController();
  const timer = setTimeout(() => limit.abort(), wait);
  try {
    return await fetch(url, { ...init, signal: limit.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** For what has to work while the page isn't running. */
export const ask = (method: string, path: string, body?: unknown) =>
  request(api() + path, {
    method,
    headers: {
      Authorization: `Bearer ${session().token}`,
      "X-Timezone-Offset": String(-new Date().getTimezoneOffset()),
      ...(body !== undefined && { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

/** Finds Hollow at an address the way people type or copy it: with or without https:// and a path. */
export async function findServer(typed: string) {
  const [, scheme, host] = /^(?:(https?):\/\/)?([^/\s]*)/i.exec(typed.trim())!;
  const bases = (scheme ? [scheme.toLowerCase()] : ["https", "http"]).flatMap((s) => [`${s}://${host}/api`, `${s}://${host}`]);
  const isHollow = async (base: string) => (await (await request(`${base}/health`, { wait: 7000 })).json()).name === "Hollow";
  const answers = await Promise.all(bases.map((base) => isHollow(base).catch(() => false)));
  const found = bases[answers.indexOf(true)];
  if (!found) throw new Error("No Hollow answers there. Check the address, and that this phone can reach it.");
  return found;
}

const DEVICE = "hollow-device";

/** Describes this phone to the server, so it can be listed and signed out. */
export function device(): Boot["device"] {
  if (!get(DEVICE)) void set(DEVICE, Array.from({ length: 4 }, () => Math.random().toString(36).slice(2, 10)).join("-"));
  return {
    deviceId: get(DEVICE)!,
    deviceName: Constants.deviceName?.trim() || (Platform.OS === "ios" ? "iPhone" : "Android phone"),
    platform: Platform.OS,
    client: "hollow-mobile",
  };
}

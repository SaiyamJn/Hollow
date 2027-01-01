import { io, type Socket } from "socket.io-client";
import { useAuth } from "@/stores/auth";
import { API_BASE } from "./server";

let socket: Socket | null = null;

/** One connection for the whole app. Keeps trying for as long as the tab is open. */
export function getSocket(): Socket {
  socket ??= io(API_BASE.startsWith("http") ? API_BASE.replace(/\/api$/, "") : window.location.origin, {
    auth: (cb) => cb({ token: useAuth.getState().token }),
    transports: ["websocket", "polling"],
    reconnectionDelay: 600,
    reconnectionDelayMax: 10_000,
    timeout: 8000,
  });
  return socket;
}

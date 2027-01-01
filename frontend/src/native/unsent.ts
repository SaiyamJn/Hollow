import { onlineManager } from "@tanstack/react-query";
import { ApiError, request } from "@/lib/api";
import { queryClient } from "@/lib/query";
import type { TaskPatch } from "@/lib/types";
import { taskActions } from "@/lib/useTasks";
import { boot, on, post } from "./bridge";
import type { UnsentRequest } from "./protocol";

/** Waits for the connection. Only what the server refuses for good is given up. */
async function send({ method, url, body, headers }: UnsentRequest): Promise<unknown> {
  const task = /^\/tasks\/([\w-]+)$/.exec(url)?.[1];
  // Shows at once, and is kept until it is sent.
  if (task && method.toUpperCase() === "PATCH") return taskActions.update(task, body as TaskPatch);
  try {
    return await request(method.toUpperCase(), url, { body, password: headers?.["x-section-password"] });
  } catch (err) {
    const { status } = err as ApiError;
    if (status && status < 500 && status !== 401 && status !== 429) return;
    await new Promise((done) => setTimeout(done, 5000));
    while (!onlineManager.isOnline()) await new Promise((done) => setTimeout(done, 1000));
    return send({ method, url, body, headers });
  }
}

let sending = false;
async function sendAll(requests: UnsentRequest[]) {
  if (sending || !requests.length) return;
  sending = true;
  for (const request of requests) {
    await send(request);
    post({ type: "sent", request });
  }
  sending = false;
  void queryClient.invalidateQueries();
}

/** Send what was done outside the interface while there was no connection. */
export function sendUnsent() {
  on("unsent", ({ requests }) => void sendAll(requests));
  void sendAll(boot.unsent);
}

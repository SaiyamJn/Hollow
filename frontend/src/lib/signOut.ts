import { confirm } from "@/components/ui/ask";
import { useAuth } from "@/stores/auth";
import { signOutSession } from "./api";
import { sendDrafts, useDrafts } from "./drafts";
import { flushEdits } from "./flush";
import { queryClient } from "./query";
import { leaveAccount } from "./session";
import { unsentTaskChanges } from "./useTasks";

/** Save what is open, warn about what can't be saved, then leave. */
export async function signOut() {
  await flushEdits();
  await sendDrafts();
  // Without an answer these wait forever.
  await Promise.race([queryClient.resumePausedMutations(), new Promise((done) => setTimeout(done, 3000))]);
  const unsent = Object.values(useDrafts.getState().drafts).map((draft) => `your edit to “${draft.title}”`);
  const tasks = unsentTaskChanges().length;
  if (tasks) unsent.push(tasks === 1 ? "a change to your tasks" : `${tasks} changes to your tasks`);
  if (
    unsent.length &&
    !(await confirm({
      title: "Sign out with unsaved edits?",
      description: `Hollow can't reach the server, so this is only saved here: ${unsent.join(", ")}. Signing out deletes it.`,
      action: "Sign out anyway",
      danger: true,
    }))
  )
    return;
  const { token } = useAuth.getState();
  if (token) await signOutSession(token).catch(() => undefined);
  leaveAccount();
}

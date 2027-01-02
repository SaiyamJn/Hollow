import { useAdmin } from "@/stores/admin";
import { useAuth } from "@/stores/auth";
import { device } from "./device";
import { API_BASE, lookForServer } from "./server";
import { endSession } from "./session";
import type {
  AdminStats,
  AuthSession,
  ChecklistItem,
  Health,
  LibraryTrash,
  LinkedPage,
  NewTask,
  Notebook,
  Page,
  PageMeta,
  QuickNote,
  RecentPage,
  SearchResults,
  Section,
  Tag,
  Task,
  TaskClasses,
  TaskPatch,
  TaskResult,
  TaskSetup,
  TrashedPage,
  User,
} from "./types";

export class ApiError extends Error {
  constructor(
    /** 0 when the server couldn't be reached. */
    public status: number,
    message: string
  ) {
    super(message);
  }
  get offline() {
    return this.status === 0;
  }
}

/** What to tell the person when something failed. */
export function errorText(err: unknown, fallback = "Something went wrong. Try again.") {
  return err instanceof ApiError ? err.message : fallback;
}

const SESSION_ENDED = new Set(["Invalid or expired token", "Session ended. Please sign in again."]);

interface Options {
  body?: unknown;
  /** Section or notebook password. Lives in memory only. */
  password?: string;
  headers?: Record<string, string>;
  /** Lets a last save finish while the tab closes. Browsers cap these bodies at 64 KB. */
  keepalive?: boolean;
  signal?: AbortSignal;
  token?: string | null;
}

export async function request<T>(method: string, path: string, options: Options = {}): Promise<T> {
  const { body, password, headers, keepalive, signal } = options;
  const token = "token" in options ? options.token : useAuth.getState().token;
  const form = body instanceof FormData;
  // Phones can wait minutes for an address that isn't on this network. Uploads take as long as they take.
  const limit = new AbortController();
  const timer = form ? undefined : setTimeout(() => limit.abort(), method === "GET" ? 12_000 : 20_000);
  signal?.addEventListener("abort", () => limit.abort());
  let res: Response;
  try {
    res = await fetch(API_BASE + path, {
      method,
      signal: limit.signal,
      keepalive,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined && !form ? { "Content-Type": "application/json" } : {}),
        // Headers can't hold most scripts, so passwords are sent percent-encoded.
        "x-hollow-encoded": "1",
        ...(password ? { "x-section-password": encodeURIComponent(password) } : {}),
        "X-Timezone-Offset": String(-new Date().getTimezoneOffset()),
        ...headers,
      },
      body: body === undefined ? undefined : form ? body : JSON.stringify(body),
    });
    // Something answered, but Hollow behind it is down or starting.
    if (res.status >= 502 && res.status <= 504) throw new Error(res.statusText);
  } catch (err) {
    if (signal?.aborted) throw err;
    void lookForServer();
    throw new ApiError(0, "Can't reach Hollow right now. Check your connection.");
  } finally {
    clearTimeout(timer);
  }

  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message = data?.error ?? (res.status >= 500 ? "Hollow is having trouble. Try again in a moment." : "That didn't work. Try again.");
    // Only end the session if the rejected token is still the one in use.
    if (res.status === 401 && SESSION_ENDED.has(message) && token && token === useAuth.getState().token) endSession();
    throw new ApiError(res.status, message);
  }
  return data as T;
}

const get = <T>(path: string, options?: Options) => request<T>("GET", path, options);
const post = <T>(path: string, body?: unknown, options?: Options) => request<T>("POST", path, { ...options, body });
const put = <T>(path: string, body: unknown, options?: Options) => request<T>("PUT", path, { ...options, body });
const patch = <T>(path: string, body: unknown, options?: Options) => request<T>("PATCH", path, { ...options, body });
const del = (path: string, permanent = false) => request<void>("DELETE", path + (permanent ? "?permanent=true" : ""));

// ── Account ──
type SignedIn = { token: string; user: User };
export const register = (input: { email: string; password: string; name: string; username: string }) =>
  post<SignedIn>("/auth/register", { ...input, ...device() }, { token: null });
/** `login` is an email or a username. */
export const signIn = (login: string, password: string) =>
  post<SignedIn>("/auth/login", { login, password, ...device() }, { token: null });
export const signOutSession = (token: string) => post("/auth/logout", undefined, { token, keepalive: true });
export const fetchMe = () => get<{ user: User }>("/auth/me").then((r) => r.user);
export const updateAccount = (input: {
  currentPassword?: string;
  name?: string;
  username?: string;
  email?: string;
  newPassword?: string;
}) => patch<{ user: User; revoked: number }>("/auth/account", input);
export const deleteAccount = (password: string) => post<void>("/auth/account/delete", { password });
export const fetchSessions = () => get<{ sessions: AuthSession[] }>("/auth/sessions").then((r) => r.sessions);
export const endOneSession = (id: string) => request<{ current: boolean }>("DELETE", `/auth/sessions/${id}`);
export const endOtherSessions = () => post<{ revoked: number }>("/auth/sessions/revoke-others");
export const fetchPreferences = () =>
  get<{ preferences: Record<string, unknown> }>("/auth/preferences").then((r) => r.preferences);
export const savePreferences = (preferences: Record<string, unknown>) =>
  put<{ preferences: Record<string, unknown> }>("/auth/preferences", { preferences });
export const exportData = () => get<unknown>("/export");
export const fetchHealth = () => get<Health>("/health", { token: null });

// ── Notebooks and sections ──
export const fetchNotebooks = () => get<Notebook[]>("/notebooks");
export const createNotebook = (title: string) => post<Notebook>("/notebooks", { title });
export const renameNotebook = (id: string, title: string) => patch<Notebook>(`/notebooks/${id}`, { title });
export const deleteNotebook = (id: string, permanent = false) => del(`/notebooks/${id}`, permanent);
export const restoreNotebook = (id: string) => post(`/notebooks/${id}/restore`);
export const createSection = (notebookId: string, title: string, password?: string) =>
  post<Section>(`/notebooks/${notebookId}/sections`, { title }, { password });
export const renameSection = (id: string, title: string) => patch<Section>(`/sections/${id}`, { title });
export const deleteSection = (id: string, permanent = false) => del(`/sections/${id}`, permanent);
export const restoreSection = (id: string) => post(`/sections/${id}/restore`);
export const fetchLibraryTrash = () => get<LibraryTrash>("/notebooks/trash");
export const reorderSections = (notebookId: string, ids: string[]) =>
  post(`/notebooks/${notebookId}/sections/reorder`, { ids });
export const reorderPages = (sectionId: string, ids: string[]) => post(`/sections/${sectionId}/pages/reorder`, { ids });

export type Lockable = "notebooks" | "sections";
export const lock = (kind: Lockable, id: string, password: string) => post(`/${kind}/${id}/lock`, { password });
export const unlock = (kind: Lockable, id: string, password: string) => post(`/${kind}/${id}/unlock`, { password });
export const removeLock = (kind: Lockable, id: string, password: string) =>
  post(`/${kind}/${id}/remove-lock`, { password });

// ── Pages ──
export const createPage = (sectionId: string, title: string, password?: string) =>
  post<PageMeta & { sectionId: string; notebookId: string }>(`/sections/${sectionId}/pages`, { title }, { password });
export const fetchPage = (id: string, password?: string) => get<Page>(`/pages/${id}`, { password });
export const savePage = (
  id: string,
  content: string,
  options: { password?: string; live?: boolean; baseUpdatedAt?: string; keepalive?: boolean } = {}
) =>
  put<PageMeta>(
    `/pages/${id}`,
    { content, baseUpdatedAt: options.baseUpdatedAt },
    {
      password: options.password,
      keepalive: options.keepalive,
      headers: options.live ? { "x-hollow-collab": "1" } : undefined,
    }
  );
export const renamePage = (id: string, title: string) => patch<LinkedPage>(`/pages/${id}`, { title });
export const movePage = (id: string, sectionId: string, from?: string, to?: string) =>
  patch<LinkedPage>(
    `/pages/${id}`,
    { sectionId },
    { password: from, headers: to ? { "x-target-section-password": encodeURIComponent(to) } : undefined }
  );
export const deletePage = (id: string, permanent = false) => del(`/pages/${id}`, permanent);
export const restorePage = (id: string) => post<TrashedPage>(`/pages/${id}/restore`);
export const fetchTrashedPages = () => get<TrashedPage[]>("/pages/trash");
export const fetchRecentPages = (limit = 8) => get<RecentPage[]>(`/pages/recent?limit=${limit}`);
export const fetchBacklinks = (id: string) => get<LinkedPage[]>(`/pages/${id}/backlinks`);
export const fetchOutlinks = (id: string) => get<LinkedPage[]>(`/pages/${id}/outlinks`);
export const addTag = (pageId: string, name: string) => post<Tag>(`/pages/${pageId}/tags`, { name });
export const removeTag = (pageId: string, tagId: string) => del(`/pages/${pageId}/tags/${tagId}`);

/** Opens today's journal page, in the person's own time zone. */
export const openDaily = (password?: string) =>
  post<{ id: string; title: string; sectionId: string; notebookId: string; created: boolean }>(
    "/pages/daily",
    { date: new Date().toLocaleDateString("en-CA") },
    { password }
  );

export async function uploadFile(pageId: string, file: File, password?: string) {
  const form = new FormData();
  form.append("file", file);
  const { url } = await post<{ url: string }>(`/pages/${pageId}/uploads`, form, { password });
  // Absolute, because the address is stored in the page and read by other clients.
  return new URL(API_BASE + url, window.location.origin).href;
}

// ── Quick notes ──
export type NoteInput = Partial<Pick<QuickNote, "title" | "content" | "color" | "pinned" | "archived" | "labels">> & {
  items?: ChecklistItem[] | null;
};
export const fetchNotes = () => get<QuickNote[]>("/quick-notes?archived=true");
export const fetchTrashedNotes = () => get<QuickNote[]>("/quick-notes?trashed=true");
/** Sending the same `id` again updates that note instead of adding another. */
export const createNote = (input: NoteInput & { id?: string; kind: QuickNote["kind"] }, keepalive = false) =>
  post<QuickNote>("/quick-notes", input, { keepalive });
/** Refused with 409 when the text changed after `baseUpdatedAt`. */
export const updateNote = (id: string, input: NoteInput & { baseUpdatedAt?: string }, keepalive = false) =>
  patch<QuickNote>(`/quick-notes/${id}`, input, { keepalive });
export const reorderNotes = (ids: string[]) => post("/quick-notes/reorder", { ids });
export const deleteNote = (id: string, permanent = false) => del(`/quick-notes/${id}`, permanent);
export const restoreNote = (id: string) => post<QuickNote>(`/quick-notes/${id}/restore`);

// ── Tasks ──
export const fetchTasks = () => get<Task[]>("/tasks");
export const fetchTrashedTasks = () => get<Task[]>("/tasks?trashed=true");
/** Sending the same `id` again changes nothing. */
export const createTask = (input: NewTask & { id: string }) => post<Task>("/tasks", input);
export const updateTask = (id: string, input: TaskPatch) => patch<TaskResult>(`/tasks/${id}`, input);
export const deleteTask = (id: string, permanent = false) => del(`/tasks/${id}`, permanent);
export const restoreTask = (id: string) => post<Task>(`/tasks/${id}/restore`);
export const fetchTaskClasses = () => get<TaskClasses>("/tasks/classes");
export const saveTaskClasses = (classes: string[], defaultClass?: string) =>
  put<Pick<TaskClasses, "classes" | "defaultClass">>("/tasks/classes/order", { classes, defaultClass });
export const saveTaskSetup = (setup: Partial<TaskSetup>) => put<TaskSetup>("/tasks/setup", setup);
export const renameTaskClass = (oldName: string, newName: string) => post("/tasks/classes/rename", { oldName, newName });
export const deleteTaskClass = (name: string) => post("/tasks/classes/delete", { name });

// ── Search ──
export const search = (query: string, signal?: AbortSignal) =>
  get<SearchResults>(`/search?q=${encodeURIComponent(query)}`, { signal });

// ── Admin (separate sign-in) ──
export const adminSignIn = (email: string, password: string) =>
  post<{ token: string; email: string }>("/admin/login", { email, password }, { token: null });

async function asAdmin<T>(run: (token: string | null) => Promise<T>) {
  try {
    return await run(useAdmin.getState().token);
  } catch (err) {
    // 403: the admin changed since this sign-in, or was switched off.
    if (err instanceof ApiError && (err.status === 401 || err.status === 403)) useAdmin.getState().signOut();
    throw err;
  }
}
export const fetchAdminStats = () => asAdmin((token) => get<AdminStats>("/admin/stats", { token }));
export const setUserPassword = (id: string, password: string) =>
  asAdmin((token) => post<{ signedOut: number }>(`/admin/users/${id}/password`, { password }, { token }));
export const deleteUser = (id: string) =>
  asAdmin((token) => request<void>("DELETE", `/admin/users/${id}`, { token }));

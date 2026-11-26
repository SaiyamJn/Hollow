import axios from "axios";
import { useAuthStore } from "../stores/auth";
import { useAdminStore } from "../stores/admin";
import { useUnlockStore } from "../stores/unlock";
import { deviceAuthMeta } from "./deviceInfo";
import { disconnectSocket } from "./socket";
import { enqueueRequest, initWebOfflineSync, type QueuedRequest } from "./offlineQueue";
import type {
  AdminStats,
  AuthSession,
  Backlink,
  ChecklistItem,
  DailyNote,
  GraphData,
  Notebook,
  Page,
  PageMeta,
  QuickNote,
  RecentPage,
  Section,
  Tag,
  Task,
  TaskFocus,
  TaskRepeatRule,
  TrashedPage,
  User,
} from "./types";

// Empty string must not win: Docker sets VITE_API_URL= which would bypass ?? and
// POST to /auth/... (SPA) → nginx 405. Always prefer a real base, default /api.
const apiBase = (import.meta.env.VITE_API_URL as string | undefined)?.trim() || "/api";

const api = axios.create({
  baseURL: apiBase,
});

api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().token;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  config.headers["X-Timezone-Offset"] = String(-new Date().getTimezoneOffset());
  return config;
});

/** Admin console uses a separate JWT (ADMIN_EMAIL / ADMIN_PASSWORD). */
const adminApi = axios.create({
  baseURL: apiBase,
});

adminApi.interceptors.request.use((config) => {
  const token = useAdminStore.getState().token;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

adminApi.interceptors.response.use(undefined, (error) => {
  const status = error.response?.status;
  if (status === 401) useAdminStore.getState().logout();
  return Promise.reject(error);
});

const SESSION_ENDED = new Set([
  "Invalid or expired token",
  "Session ended. Please sign in again.",
]);

// Expired/invalid JWT -> drop the session and land on /login. A 401 with a
// section-password message is NOT a session problem, so leave those alone.
api.interceptors.response.use(undefined, (error) => {
  const status = error.response?.status;
  const message = error.response?.data?.error;
  if (status === 401 && typeof message === "string" && SESSION_ENDED.has(message)) {
    useAuthStore.getState().logout();
    useUnlockStore.getState().clearAll();
    disconnectSocket();
  }

  const config = error.config;
  const isNetworkError = !error.response;
  const method = config?.method?.toLowerCase();
  const isWrite = method && method !== "get";
  const url = String(config?.url ?? "");
  const isAuth = url.includes("/auth/");

  if (isNetworkError && isWrite && !isAuth && config && !(config as any).__queued) {
    try {
      enqueueRequest({
        method: config.method!,
        url: config.url!,
        data: config.data ? (typeof config.data === "string" ? JSON.parse(config.data) : config.data) : undefined,
        headers: config.headers?.["x-section-password"]
          ? { "x-section-password": String(config.headers["x-section-password"]) }
          : undefined,
      });
      (error as any).queued = true;
    } catch {
      // ignore JSON parse failure
    }
  }

  return Promise.reject(error);
});

export function initOfflineSync(onSuccess?: () => void) {
  return initWebOfflineSync((req: QueuedRequest) => {
    return api.request({
      method: req.method,
      url: req.url,
      data: req.data,
      headers: req.headers,
    });
  }, onSuccess);
}

function sectionHeaders(password?: string) {
  return password ? { "x-section-password": password } : {};
}

// ---- auth ----
export async function register(email: string, password: string, name: string, username: string) {
  const { data } = await api.post<{ token: string; user: User }>("/auth/register", {
    email,
    password,
    name,
    username,
    ...deviceAuthMeta(),
  });
  return data;
}

/** `login` may be email or username. */
export async function login(login: string, password: string) {
  const { data } = await api.post<{ token: string; user: User }>("/auth/login", {
    login,
    password,
    ...deviceAuthMeta(),
  });
  return data;
}

export async function fetchAuthSessions() {
  const { data } = await api.get<{ sessions: AuthSession[] }>("/auth/sessions");
  return data.sessions;
}

export async function revokeAuthSession(id: string) {
  const { data } = await api.delete<{ ok: boolean; current: boolean }>(`/auth/sessions/${id}`);
  return data;
}

export async function revokeOtherAuthSessions() {
  const { data } = await api.post<{ ok: boolean; revoked: number }>("/auth/sessions/revoke-others");
  return data;
}

export async function logoutAuthSession() {
  await api.post("/auth/logout");
}

export async function updateAccount(input: {
  currentPassword?: string;
  name?: string;
  username?: string;
  email?: string;
  newPassword?: string;
}) {
  const { data } = await api.patch<{ user: User; revoked: number }>("/auth/account", input);
  return data;
}

// ---- notebooks / sections ----
export async function fetchNotebooks() {
  const { data } = await api.get<Notebook[]>("/notebooks");
  return data;
}

export async function createNotebook(title: string) {
  const { data } = await api.post<Notebook>("/notebooks", { title });
  return data;
}

export async function renameNotebook(id: string, title: string) {
  const { data } = await api.patch<Notebook>(`/notebooks/${id}`, { title });
  return data;
}

export async function deleteNotebook(id: string) {
  await api.delete(`/notebooks/${id}`);
}

export async function createSection(notebookId: string, title: string, notebookPassword?: string) {
  const { data } = await api.post<Section>(
    `/notebooks/${notebookId}/sections`,
    { title },
    { headers: sectionHeaders(notebookPassword) }
  );
  return data;
}

export async function renameSection(sectionId: string, title: string) {
  const { data } = await api.patch<Section>(`/sections/${sectionId}`, { title });
  return data;
}

export async function deleteSection(sectionId: string) {
  await api.delete(`/sections/${sectionId}`);
}

export async function lockNotebook(notebookId: string, password: string) {
  await api.post(`/notebooks/${notebookId}/lock`, { password });
}

export async function unlockNotebook(notebookId: string, password: string) {
  await api.post(`/notebooks/${notebookId}/unlock`, { password });
}

export async function lockSection(sectionId: string, password: string) {
  await api.post(`/sections/${sectionId}/lock`, { password });
}

export async function unlockSection(sectionId: string, password: string) {
  await api.post(`/sections/${sectionId}/unlock`, { password });
}

export async function removeNotebookLock(notebookId: string, password: string) {
  await api.post(`/notebooks/${notebookId}/remove-lock`, { password });
}

export async function removeSectionLock(sectionId: string, password: string) {
  await api.post(`/sections/${sectionId}/remove-lock`, { password });
}

// ---- pages ----
export async function createPage(sectionId: string, title: string, sectionPassword?: string) {
  const { data } = await api.post<PageMeta & { sectionId: string }>(
    `/sections/${sectionId}/pages`,
    { title },
    { headers: sectionHeaders(sectionPassword) }
  );
  return data;
}

export async function fetchPage(pageId: string, sectionPassword?: string) {
  const { data } = await api.get<Page>(`/pages/${pageId}`, { headers: sectionHeaders(sectionPassword) });
  return data;
}

export async function savePageContent(pageId: string, content: string, sectionPassword?: string) {
  const { data } = await api.put<Page>(`/pages/${pageId}`, { content }, { headers: sectionHeaders(sectionPassword) });
  return data;
}

export async function renamePage(pageId: string, title: string) {
  const { data } = await api.patch<PageMeta>(`/pages/${pageId}`, { title });
  return data;
}

export async function movePage(pageId: string, sectionId: string) {
  const { data } = await api.patch<PageMeta>(`/pages/${pageId}`, { sectionId });
  return data;
}

export async function uploadPageFile(pageId: string, file: File, sectionPassword?: string) {
  const form = new FormData();
  form.append("file", file);
  const { data } = await api.post<{ url: string }>(`/pages/${pageId}/uploads`, form, {
    headers: {
      ...sectionHeaders(sectionPassword),
      "Content-Type": "multipart/form-data",
    },
  });
  return data.url;
}

export function publicUploadUrl(relativePath: string) {
  const base = apiBase.startsWith("http")
    ? apiBase
    : `${window.location.origin}${apiBase.startsWith("/") ? apiBase : `/${apiBase}`}`;
  const clean = base.replace(/\/$/, "");
  const path = relativePath.startsWith("/") ? relativePath : `/${relativePath}`;
  return `${clean}${path}`;
}

export async function reorderSections(notebookId: string, ids: string[]) {
  await api.post(`/notebooks/${notebookId}/sections/reorder`, { ids });
}

export async function reorderPages(sectionId: string, ids: string[]) {
  await api.post(`/sections/${sectionId}/pages/reorder`, { ids });
}

/** Soft-delete into the recycle bin (kept 7 days). */
export async function deletePage(pageId: string) {
  await api.delete(`/pages/${pageId}`);
}

export async function deletePagePermanent(pageId: string) {
  await api.delete(`/pages/${pageId}`, { params: { permanent: "true" } });
}

export async function restorePage(pageId: string) {
  const { data } = await api.post<TrashedPage>(`/pages/${pageId}/restore`);
  return data;
}

export async function fetchTrashedPages() {
  const { data } = await api.get<TrashedPage[]>("/pages/trash");
  return data;
}

export async function fetchBacklinks(pageId: string) {
  const { data } = await api.get<Backlink[]>(`/pages/${pageId}/backlinks`);
  return data;
}

export async function fetchOutlinks(pageId: string) {
  const { data } = await api.get<Backlink[]>(`/pages/${pageId}/outlinks`);
  return data;
}

export async function fetchRecentPages(limit = 8) {
  const { data } = await api.get<RecentPage[]>("/pages/recent", { params: { limit } });
  return data;
}

// "en-CA" formats as YYYY-MM-DD in the user's local timezone.
function todayISO() {
  return new Date().toLocaleDateString("en-CA");
}

export async function openDailyNote() {
  const { data } = await api.post<DailyNote>("/pages/daily", { date: todayISO() });
  return data;
}

// ---- graph ----
export async function fetchGraph(notebookId: string) {
  const { data } = await api.get<GraphData>(`/notebooks/${notebookId}/graph`);
  return data;
}

// ---- quick notes ----
export async function fetchQuickNotes(includeArchived: boolean, trashed = false) {
  const { data } = await api.get<QuickNote[]>("/quick-notes", {
    params: {
      ...(includeArchived ? { archived: "true" } : {}),
      ...(trashed ? { trashed: "true" } : {}),
    },
  });
  return data;
}

export async function createQuickNote(input: {
  title?: string;
  content?: string;
  color?: string;
  kind?: "note" | "list";
  items?: ChecklistItem[];
  archived?: boolean;
}) {
  const { data } = await api.post<QuickNote>("/quick-notes", input);
  return data;
}

export async function updateQuickNote(
  id: string,
  patch: Partial<Pick<QuickNote, "title" | "content" | "color" | "pinned" | "archived" | "items">>
) {
  const { data } = await api.patch<QuickNote>(`/quick-notes/${id}`, patch);
  return data;
}

export async function reorderQuickNotes(ids: string[]) {
  await api.post("/quick-notes/reorder", { ids });
}

/** Soft-delete into the recycle bin (kept 7 days). */
export async function deleteQuickNote(id: string) {
  await api.delete(`/quick-notes/${id}`);
}

export async function deleteQuickNotePermanent(id: string) {
  await api.delete(`/quick-notes/${id}`, { params: { permanent: "true" } });
}

export async function restoreQuickNote(id: string) {
  const { data } = await api.post<QuickNote>(`/quick-notes/${id}/restore`);
  return data;
}

// ---- tasks ----
export async function fetchTasks() {
  const { data } = await api.get<Task[]>("/tasks");
  return data;
}

export async function fetchTask(id: string) {
  const { data } = await api.get<Task>(`/tasks/${id}`);
  return data;
}

export async function fetchTrashedTasks() {
  const { data } = await api.get<Task[]>("/tasks", { params: { trashed: "true" } });
  return data;
}

export async function createTask(input: {
  title: string;
  description?: string;
  group?: string;
  dueAt?: string;
  parentTaskId?: string;
  starred?: boolean;
  focus?: TaskFocus;
  repeatRule?: TaskRepeatRule | null;
  repeatDays?: number[] | null;
  repeatInterval?: number | null;
  repeatEnd?: "never" | "on" | "after" | null;
  repeatUntil?: string | null;
  repeatCount?: number | null;
}) {
  const { data } = await api.post<Task>("/tasks", input);
  return data;
}

export type TaskMutationResult = Task & {
  spawnedTask?: Task | null;
  rolledBackTaskId?: string | null;
};

const taskMutationQueue = new Map<string, Promise<unknown>>();

function enqueueTaskMutation<T>(id: string, work: () => Promise<T>): Promise<T> {
  const prev = taskMutationQueue.get(id) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(work);
  taskMutationQueue.set(id, next);
  next.finally(() => {
    if (taskMutationQueue.get(id) === next) taskMutationQueue.delete(id);
  });
  return next;
}

export async function updateTask(
  id: string,
  patch: {
    title?: string;
    description?: string;
    group?: string;
    done?: boolean;
    starred?: boolean;
    focus?: TaskFocus;
    dueAt?: string | null;
    repeatRule?: TaskRepeatRule | null;
    repeatDays?: number[] | null;
    repeatInterval?: number | null;
    repeatEnd?: "never" | "on" | "after" | null;
    repeatUntil?: string | null;
    repeatCount?: number | null;
  }
): Promise<TaskMutationResult> {
  return enqueueTaskMutation(id, async () => {
    const { data } = await api.patch<TaskMutationResult>(`/tasks/${id}`, patch);
    if (patch.done) {
      void import("./notify").then((m) => m.dismissTaskNotification(id)).catch(() => undefined);
    }
    return data;
  });
}

/** Soft-delete into the recycle bin (kept 7 days). */
export async function deleteTask(id: string) {
  await api.delete(`/tasks/${id}`);
  void import("./notify").then((m) => m.dismissTaskNotification(id)).catch(() => undefined);
}

export async function deleteTaskPermanent(id: string) {
  await api.delete(`/tasks/${id}`, { params: { permanent: "true" } });
  void import("./notify").then((m) => m.dismissTaskNotification(id)).catch(() => undefined);
}

export async function restoreTask(id: string) {
  const { data } = await api.post<Task>(`/tasks/${id}/restore`);
  return data;
}

export interface TaskClassesData {
  classes: string[];
  defaultClass: string;
}

export async function fetchTaskClasses(): Promise<TaskClassesData> {
  const { data } = await api.get<TaskClassesData>("/tasks/classes");
  return data;
}

export async function updateTaskClassesOrder(classes: string[], defaultClass?: string) {
  const { data } = await api.put<{ ok: boolean; classes: string[]; defaultClass: string }>("/tasks/classes/order", {
    classes,
    defaultClass,
  });
  return data;
}

export async function renameTaskClass(oldName: string, newName: string) {
  const { data } = await api.post<{ ok: boolean; oldName: string; newName: string }>("/tasks/classes/rename", {
    oldName,
    newName,
  });
  return data;
}

export async function deleteTaskClass(name: string) {
  const { data } = await api.post<{ ok: boolean; name: string }>("/tasks/classes/delete", {
    name,
  });
  return data;
}

interface HealthInfo {
  ok: boolean;
  name?: string;
  version?: string;
  service?: string;
  time?: string;
}

export async function fetchHealth() {
  const { data } = await api.get<HealthInfo>("/health");
  return data;
}

// ---- admin ----
export async function adminLogin(email: string, password: string) {
  // Use the shared client without requiring an admin session yet.
  const { data } = await api.post<{ token: string; email: string }>("/admin/login", {
    email,
    password,
  });
  return data;
}

export async function fetchAdminStats() {
  const { data } = await adminApi.get<AdminStats>("/admin/stats");
  return data;
}

export async function deleteAdminUser(userId: string) {
  await adminApi.delete(`/admin/users/${userId}`);
}

// ---- tags ----
export async function addTagToPage(pageId: string, name: string) {
  const { data } = await api.post<Tag>(`/pages/${pageId}/tags`, { name });
  return data;
}

export async function removeTagFromPage(pageId: string, tagId: string) {
  await api.delete(`/pages/${pageId}/tags/${tagId}`);
}

// ---- preferences ----
export async function fetchPreferences(): Promise<Record<string, any>> {
  const { data } = await api.get<{ preferences: Record<string, any> }>("/auth/preferences");
  return data?.preferences ?? {};
}

export async function updatePreferences(preferences: Record<string, any>): Promise<Record<string, any>> {
  const { data } = await api.put<{ preferences: Record<string, any> }>("/auth/preferences", { preferences });
  return data?.preferences ?? {};
}


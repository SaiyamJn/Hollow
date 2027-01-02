export interface User {
  id: string;
  email: string;
  username: string;
  name: string;
  preferences?: Record<string, unknown>;
}

export interface AuthSession {
  id: string;
  deviceName: string;
  platform: string;
  client: string;
  createdAt: string;
  lastSeenAt: string;
  current: boolean;
}

export interface PageMeta {
  id: string;
  title: string;
  updatedAt: string;
}

export interface Section {
  id: string;
  title: string;
  notebookId: string;
  isLocked: boolean;
  pages: PageMeta[];
}

export interface Notebook {
  id: string;
  title: string;
  isLocked: boolean;
  sections: Section[];
}

export interface Tag {
  id: string;
  name: string;
}

export interface Page extends PageMeta {
  content: string;
  sectionId: string;
  tags: Tag[];
  section: { id: string; title: string; notebookId: string; isLocked: boolean; notebook: { id: string; title: string; isLocked: boolean } };
}

export interface LinkedPage extends PageMeta {
  sectionId: string;
  notebookId: string;
}

export interface RecentPage extends PageMeta {
  section: {
    id: string;
    title: string;
    isLocked: boolean;
    notebookId: string;
    notebook: { title: string; isLocked: boolean };
  };
}

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface QuickNote {
  id: string;
  title: string;
  content: string;
  kind: "note" | "list";
  items: ChecklistItem[] | null;
  color: string;
  pinned: boolean;
  archived: boolean;
  labels: string[];
  sortOrder: number;
  deletedAt: string | null;
  createdAt: string;
  /** When its text last changed. */
  updatedAt: string;
}

export type RepeatRule = "daily" | "weekly" | "monthly" | "yearly";
export type RepeatEnd = "never" | "on" | "after";
export type TaskFocus = "none" | "critical" | "steady" | "swift" | "quiet";

export interface Task {
  id: string;
  title: string;
  description: string;
  /** Shown as "class" in the app. */
  group: string;
  done: boolean;
  completedAt: string | null;
  starred: boolean;
  focus: TaskFocus;
  dueAt: string | null;
  repeatRule: RepeatRule | null;
  /** Weekdays 0=Sun…6=Sat when weekly */
  repeatDays: number[] | null;
  repeatInterval: number;
  repeatEnd: RepeatEnd | null;
  repeatUntil: string | null;
  repeatCount: number | null;
  spawnedTaskId: string | null;
  parentTaskId: string | null;
  /** Column on the board, by id. */
  status: string;
  /** Section of its class, by id. */
  section: string;
  labels: string[];
  /** The day it was picked for My Day, as YYYY-MM-DD. */
  myDay: string | null;
  /** Chosen order, highest on top. */
  order: number;
  subtasks?: Task[];
  deletedAt: string | null;
  createdAt: string;
}

export type TaskPatch = Partial<
  Pick<
    Task,
    | "title"
    | "description"
    | "group"
    | "done"
    | "starred"
    | "focus"
    | "dueAt"
    | "repeatRule"
    | "repeatDays"
    | "repeatInterval"
    | "repeatEnd"
    | "repeatUntil"
    | "repeatCount"
    | "status"
    | "section"
    | "labels"
    | "myDay"
    | "order"
  >
>;

export interface NewTask extends Omit<TaskPatch, "dueAt" | "done"> {
  title: string;
  dueAt?: string;
  parentTaskId?: string;
}

export type TaskResult = Task & { spawnedTask?: Task; rolledBackTaskId?: string };

export interface Named {
  id: string;
  name: string;
}
export interface Column extends Named {
  /** More cards than this is too many at once. */
  limit?: number;
}
export interface Label extends Named {
  color: string;
}
/** How a person has arranged their tasks. Tasks refer to all of it by id, so renaming touches none of them. */
export interface TaskSetup {
  columns: Column[];
  labels: Label[];
  /** By class. The tasks without one are under "". */
  lists: Record<string, { color?: string; sections?: Named[] }>;
}
export interface TaskClasses extends TaskSetup {
  classes: string[];
  defaultClass: string;
}

export interface TrashedPage extends PageMeta {
  deletedAt: string;
  sectionId: string;
  sectionTitle: string;
  notebookId: string;
  notebookTitle: string;
}

export interface LibraryTrash {
  notebooks: { id: string; title: string; deletedAt: string; sections: number; pages: number }[];
  sections: { id: string; title: string; deletedAt: string; notebookId: string; notebookTitle: string; pages: number }[];
}

export interface SearchResults {
  pages: {
    id: string;
    title: string;
    sectionId: string;
    sectionTitle: string;
    notebookId: string;
    notebookTitle: string;
    locked: boolean;
    snippet: string | null;
  }[];
  notes: { id: string; title: string; kind: "note" | "list"; archived: boolean; snippet: string }[];
  tasks: { id: string; title: string; done: boolean; dueAt: string | null; parentTaskId: string | null; snippet: string | null }[];
}

export interface AdminStats {
  totals: Record<"users" | "notebooks" | "sections" | "pages" | "quickNotes" | "tasks" | "links", number>;
  users: {
    id: string;
    name: string;
    username: string;
    email: string;
    joinedAt: string;
    notebooks: number;
    sections: number;
    lockedSections: number;
    pages: number;
    quickNotes: number;
    tasks: number;
    tasksDone: number;
    contentBytes: number;
    lastActive: string | null;
  }[];
}

export interface Health {
  ok: boolean;
  version: string;
  registration: boolean;
}

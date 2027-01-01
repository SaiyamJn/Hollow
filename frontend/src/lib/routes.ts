/**
 * Every screen inside the app. Pages link to each other by these paths, in
 * their saved content, so the paths can't change.
 */
const PATTERNS = {
  home: /^\/$/,
  notebooks: /^\/notebooks$/,
  notebook: /^\/notebooks\/(?<notebookId>[^/]+)$/,
  map: /^\/notebooks\/(?<notebookId>[^/]+)\/graph$/,
  page: /^\/notebooks\/(?<notebookId>[^/]+)\/sections\/(?<sectionId>[^/]+)\/pages\/(?<pageId>[^/]+)$/,
  notes: /^\/quick-notes$/,
  tasks: /^\/tasks$/,
  calendar: /^\/calendar$/,
  bin: /^\/recycle-bin$/,
  settings: /^\/settings$/,
};

export type ScreenName = keyof typeof PATTERNS;
export interface Route {
  screen: ScreenName;
  params: { notebookId?: string; sectionId?: string; pageId?: string };
}

export function matchRoute(pathname: string): Route | null {
  const path = pathname.replace(/(.)\/$/, "$1");
  for (const [screen, pattern] of Object.entries(PATTERNS)) {
    const match = pattern.exec(path);
    if (match) return { screen: screen as ScreenName, params: { ...match.groups } };
  }
  return null;
}

export const notebookPath = (id: string) => `/notebooks/${id}`;
export const mapPath = (notebookId: string) => `/notebooks/${notebookId}/graph`;
export const pagePath = (page: { id: string; sectionId: string; notebookId: string }) =>
  `/notebooks/${page.notebookId}/sections/${page.sectionId}/pages/${page.id}`;

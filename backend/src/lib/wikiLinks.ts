// `[[Page title]]` links: finding their targets and renaming them in place.
import * as Y from "yjs";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

export interface LinkTarget {
  id: string;
  title: string;
  /** Titles only resolve inside the source page's own notebook; ids resolve anywhere. */
  sameNotebook: boolean;
}

/** Target page ids from `[[Title]]` text and /pages/:id hrefs in page content. */
export function resolveLinks(content: string, sourcePageId: string, pages: LinkTarget[]): string[] {
  const titles = new Set<string>();
  eachText(content, (text) => {
    for (const m of text.matchAll(/\[\[([^[\]]+)\]\]/g)) titles.add(m[1].trim().toLowerCase());
  });
  const ids = new Set([...content.matchAll(new RegExp(`/pages/(${UUID})`, "gi"))].map((m) => m[1].toLowerCase()));
  return pages
    .filter((p) => p.id !== sourcePageId)
    .filter((p) => ids.has(p.id) || (p.sameNotebook && titles.has(p.title.trim().toLowerCase())))
    .map((p) => p.id);
}

function linkPattern(title: string) {
  return new RegExp(`\\[\\[${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\]\\]`, "gi");
}

/** Page content is BlockNote JSON, or plain text on very old pages. */
function parseBlocks(content: string): unknown[] | null {
  try {
    const parsed = JSON.parse(content);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function eachText(content: string, visit: (text: string) => void) {
  const walk = (node: unknown) => {
    if (typeof node === "string") visit(node);
    else if (node && typeof node === "object") Object.values(node).forEach(walk);
  };
  const blocks = parseBlocks(content);
  if (blocks) walk(blocks);
  else visit(content);
}

/** Rewrite `[[from]]` to `[[to]]` in stored content without ever touching the JSON around it. */
export function renameInContent(content: string, from: string, to: string): string {
  const pattern = linkPattern(from);
  const swap = (text: string) => text.replace(pattern, () => `[[${to}]]`);
  const walk = (node: unknown): unknown => {
    if (typeof node === "string") return swap(node);
    if (Array.isArray(node)) return node.map(walk);
    if (node && typeof node === "object") {
      return Object.fromEntries(Object.entries(node).map(([key, value]) => [key, walk(value)]));
    }
    return node;
  };
  const blocks = parseBlocks(content);
  return blocks ? JSON.stringify(walk(blocks)) : swap(content);
}

/** The same rename inside a Yjs document, keeping the link mark on the new text. */
export function renameInDoc(doc: Y.Doc, from: string, to: string): boolean {
  const pattern = linkPattern(from);
  let changed = false;

  const visit = (node: Y.XmlElement | Y.XmlText | Y.XmlHook) => {
    if (node instanceof Y.XmlElement) return node.toArray().forEach(visit);
    if (!(node instanceof Y.XmlText)) return;
    const marks: object[] = [];
    let text = "";
    for (const op of node.toDelta() as { insert: unknown; attributes?: object }[]) {
      // Embedded objects occupy one position, like a character.
      const piece = typeof op.insert === "string" ? op.insert : "\uFFFC";
      text += piece;
      for (let i = 0; i < piece.length; i++) marks.push(op.attributes ?? {});
    }
    for (const match of [...text.matchAll(pattern)].reverse()) {
      node.delete(match.index, match[0].length);
      node.insert(match.index, `[[${to}]]`, marks[match.index]);
      changed = true;
    }
  };

  doc.transact(() => doc.getXmlFragment("document-store").toArray().forEach(visit));
  return changed;
}

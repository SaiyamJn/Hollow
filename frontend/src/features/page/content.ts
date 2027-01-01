import { BlockNoteEditor, BlockNoteSchema, defaultBlockSpecs, type PartialBlock } from "@blocknote/core";
import { _blocksToProsemirrorNode, blocksToYXmlFragment } from "@blocknote/core/yjs";
import type * as Y from "yjs";
import { Drawing } from "./Drawing";

export const schema = BlockNoteSchema.create({
  blockSpecs: { ...defaultBlockSpecs, annotation: Drawing() },
});
export type HollowEditor = typeof schema.BlockNoteEditor;
export type HollowBlock = typeof schema.PartialBlock;

/** Never shown. Knows the schema, for reading saved content. */
let reader: HollowEditor | undefined;
const getReader = () => (reader ??= BlockNoteEditor.create({ schema }));

/** All text in a block whose shape we don't know. */
function textIn(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(textIn).join("");
  if (!value || typeof value !== "object") return "";
  const { text, content, rows, cells } = value as Record<string, unknown>;
  return textIn(text ?? content ?? rows ?? cells);
}

function readable(block: PartialBlock): HollowBlock {
  const children = block.children?.map(readable) as HollowBlock["children"];
  // Early phone versions had their own name for quotes.
  const known = { ...block, type: (block.type as string) === "blockquote" ? "quote" : block.type, children } as HollowBlock;
  try {
    _blocksToProsemirrorNode(getReader(), [known]);
    return known;
  } catch {
    return { id: block.id, type: "paragraph", content: textIn(block.content), children } as HollowBlock;
  }
}

/** Saved content as blocks. The oldest pages are plain text, one paragraph a line. */
export function readContent(raw: string): HollowBlock[] {
  if (!raw.trim()) return [];
  try {
    const blocks = JSON.parse(raw);
    if (Array.isArray(blocks)) return blocks.map(readable);
  } catch {
    // Not JSON: plain text
  }
  return raw.split("\n").map((line) => ({ type: "paragraph", content: line }));
}

/** The part of the shared document that holds the page. Every stored document uses this name. */
export const fragmentOf = (doc: Y.Doc) => doc.getXmlFragment("document-store");

export function fillDoc(doc: Y.Doc, raw: string) {
  const blocks = readContent(raw);
  if (blocks.length) blocksToYXmlFragment(getReader(), blocks as HollowEditor["document"], fragmentOf(doc));
}

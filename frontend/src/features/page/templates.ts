import type { HollowBlock } from "./content";

const heading = (content: string): HollowBlock => ({ type: "heading", props: { level: 2 }, content });
const text: HollowBlock = { type: "paragraph" };
const bullet: HollowBlock = { type: "bulletListItem" };
const check: HollowBlock = { type: "checkListItem" };

/** Starting points offered on an empty page. */
export const TEMPLATES: { name: string; blocks: HollowBlock[] }[] = [
  {
    name: "Meeting notes",
    blocks: [heading("Agenda"), bullet, heading("Notes"), text, heading("Action items"), check],
  },
  {
    name: "Weekly review",
    blocks: [heading("What went well"), bullet, heading("What didn't"), bullet, heading("Focus for next week"), check],
  },
  {
    name: "Research",
    blocks: [heading("Question"), text, heading("Sources"), bullet, heading("Notes"), text, heading("Summary"), text],
  },
  {
    name: "Journal entry",
    blocks: [heading("Today"), text, heading("On my mind"), text, heading("Grateful for"), bullet],
  },
];

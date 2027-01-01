import { part } from "@/lib/part";

/** The mark in 3D. It is only there to be looked at, so the screen around it comes first. */
export const MarkScene = part(async () => {
  await new Promise((go) => setTimeout(go, 60));
  return import("./MarkScene");
});

import { create } from "zustand";

/** Where the person stands: in front of Hollow, at its door, or on the way in. */
export type Standing = "front" | "door" | "in";

export const useThreshold = create<{ standing: Standing; lit: boolean }>()(() => ({ standing: "front", lit: true }));

/** How long walking in takes. Pages wait for it before they leave. */
export const WALK_MS = 620;

import { post } from "../bridge";

/** A short tap in the hand. */
export const tick = () => post({ type: "tick" });

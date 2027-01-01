import { boot } from "../bridge";

/** Describes this phone to the server, so it can be listed and signed out. */
export const device = () => boot.device;

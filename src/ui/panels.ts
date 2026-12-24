import { shared } from "./shared.ts";

export type Panel = "cart" | "search" | "wallet";

/** Which side panel is open, if any. */
export const panel = shared<Panel | undefined>(undefined);

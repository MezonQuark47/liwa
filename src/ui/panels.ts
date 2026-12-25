import { shared } from "./shared.ts";

export type Panel = "cart" | "search" | "wallet" | "news" | "about" | "prices" | "sell";

/** Which side panel is open, if any. */
export const panel = shared<Panel | undefined>(undefined);

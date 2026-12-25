import type { Work } from "./state.ts";

/** What takes no room itself but can turn around or hide the letters next to it. */
const HIDDEN = /[\u0000-\u001F\u007F-\u009F\u00AD\u061C\u180E\u200B\u200E\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;

/** Texts on the chain come from strangers. They get one line, nothing hidden, and no more room than a page has. */
export function tidy(text: string, most: number): string {
  const letters = [...text.slice(0, 8 * most).replace(/\s+/g, " ").replace(HIDDEN, "").trim()];
  return letters.length > most ? `${letters.slice(0, most).join("").trimEnd()}…` : letters.join("");
}

export const tidyName = (text: string) => tidy(text, 80);
export const tidyAbout = (text: string) => tidy(text, 1000);

/** The same for all that a piece says about itself. */
export const tidyWork = <T extends Pick<Work, "name" | "about" | "traits">>(work: T): T => ({
  ...work,
  name: tidyName(work.name),
  about: tidyAbout(work.about),
  traits: work.traits.slice(0, 40).map(({ name, value }) => ({ name: tidy(name, 40), value: tidy(value, 60) })),
});

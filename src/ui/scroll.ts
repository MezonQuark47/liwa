import Lenis from "lenis";

const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
const lenis = calm.matches ? undefined : new Lenis({ autoRaf: true, lerp: 0.13 });

/** Goes there at once, also in the middle of a smooth scroll. */
export function jump(top: number) {
  if (lenis) {
    lenis.resize();
    lenis.scrollTo(top, { immediate: true, force: true });
  } else window.scrollTo({ top, behavior: "instant" });
}

export function glide(to: number | HTMLElement, offset = 0) {
  if (lenis) lenis.scrollTo(to, { offset, duration: 1.1 });
  else if (typeof to === "number") window.scrollTo({ top: to });
  else to.scrollIntoView();
}

export const isCalm = () => calm.matches;

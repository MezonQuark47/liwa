import { useEffect, useRef } from "react";
import { isCalm } from "../ui/scroll.ts";
import { type Paper, paper } from "./paper.ts";
import { chosenHour, hourThere, lightAt } from "./sun.ts";
import { drawFrond, MOST, WALL } from "./wall.ts";

const DENSITY = 0.5;

/** How much of the shade is kept off a thing, and how much once somebody points at it. On the front wall the light may play over the pictures. */
const THINGS = [
  { what: ".item-picture, .warp, .drop img", resting: 1, pointed: 1, round: 0 },
  { what: ".card-picture, .set-cover", resting: 0.72, pointed: 1, round: 0 },
  { what: ".hung", resting: 0.15, pointed: 1, round: 0 },
  { what: ".collection-head, .cloth", resting: 0.55, pointed: 0.55, round: 0 },
  { what: ".box", resting: 0.55, pointed: 0.55, round: 20 },
];
const ALL = THINGS.map((thing) => thing.what).join();

/** Lies over the page and is multiplied with it, so the same sun falls on the wall and on what hangs there. */
export function Light() {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    let sheet: Paper;
    try {
      sheet = paper(box.current!, WALL);
    } catch {
      return;
    }
    sheet.picture("frond", drawFrond());
    let [wide, high] = [0, 0];
    const resize = () => {
      // Without the scroll bar, which the window would count in.
      ({ clientWidth: wide, clientHeight: high } = box.current!);
      sheet.resize(wide * DENSITY, high * DENSITY);
      sheet.set("size", wide, high);
      sheet.set("density", DENSITY);
    };
    resize();

    let frame = 0;
    let before = 0;
    let scroll = 0;
    let busy = false;
    let hour = chosenHour.get() ?? hourThere();
    let under: Element | null = null;
    let air = "";
    const lifts = new WeakMap<Element, (typeof THINGS)[number] & { now: number }>();
    const liftOf = (thing: Element) => {
      const known = lifts.get(thing);
      if (known) return known;
      const kind = THINGS.find(({ what }) => thing.matches(what))!;
      const lift = { ...kind, now: kind.resting };
      lifts.set(thing, lift);
      return lift;
    };
    const places = new Float32Array(MOST * 4);
    const corners = new Float32Array(MOST);
    const lifted = new Float32Array(MOST);

    const point = (event: PointerEvent) => {
      under = (event.target as Element).closest?.(ALL) ?? null;
    };
    const draw = (time: number) => {
      frame = requestAnimationFrame(draw);
      // Leaves in a light wind do not need sixty frames, but whatever moves with the page does.
      if (!busy && !under && window.scrollY === scroll && time - before < 30) return;
      const step = Math.min((time - before) / 1000, 0.1);
      before = time;
      scroll = window.scrollY;
      busy = false;

      const goal = chosenHour.get() ?? hourThere();
      const apart = ((goal - hour + 36) % 24) - 12;
      hour = Math.abs(apart) < 0.002 ? goal : (hour + apart * (1 - Math.exp(-step * 5)) + 24) % 24;
      const now = lightAt(hour);
      // The shadows of the pictures and the band behind the header are plain CSS. They change slowly, and every change costs a new layout of colours.
      const mean = now.light.map((v, i) => Math.round(255 * (v * 0.7 + now.shade[i]! * 0.3)));
      const next = `${now.x.toFixed(2)}|${now.y.toFixed(2)}|rgb(${mean})`;
      if (next !== air) {
        air = next;
        for (const [i, name] of ["--cast-x", "--cast-y", "--air"].entries()) root.style.setProperty(name, next.split("|")[i]!);
      }

      let count = 0;
      for (const thing of document.querySelectorAll(ALL)) {
        const r = thing.getBoundingClientRect();
        if (r.bottom < -80 || r.top > high + 80 || r.right < 0 || r.left > wide) continue;
        const lift = liftOf(thing);
        const to = thing === under ? lift.pointed : lift.resting;
        lift.now = Math.abs(to - lift.now) < 0.004 ? to : lift.now + (to - lift.now) * (1 - Math.exp(-step * 6));
        if (lift.now !== to) busy = true;
        places.set([r.x + r.width / 2, r.y + r.height / 2, r.width / 2, r.height / 2], count * 4);
        corners[count] = lift.round;
        lifted[count] = lift.now;
        if (++count === MOST) break;
      }

      sheet.count("count", count);
      sheet.list("places", 4, places);
      sheet.list("corners", 1, corners);
      sheet.list("lifted", 1, lifted);
      sheet.set("scroll", scroll);
      sheet.set("clock", isCalm() ? 0 : time / 1000);
      sheet.set("lean", now.lean);
      sheet.set("light", ...now.light);
      sheet.set("shade", ...now.shade);
      sheet.draw();
    };
    const watcher = new ResizeObserver(resize);
    watcher.observe(box.current!);
    window.addEventListener("pointermove", point, { passive: true });
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      watcher.disconnect();
      window.removeEventListener("pointermove", point);
      sheet.dispose();
    };
  }, []);

  return <div ref={box} className="light" aria-hidden />;
}

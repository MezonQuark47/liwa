import { addTransitionType, type AnchorHTMLAttributes, createContext, type MouseEvent, type ReactNode, startTransition, use, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { jump } from "./scroll.ts";

export interface Place {
  path: string;
  query: URLSearchParams;
  /** Tells two visits to the same address apart, so that each keeps its own scroll position. */
  visit: string;
}

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
const spots = new Map<string, number>();

function here(): Place {
  const { pathname, search } = window.location;
  const path = (pathname.startsWith(BASE) ? pathname.slice(BASE.length) : pathname) || "/";
  return { path, query: new URLSearchParams(search), visit: (history.state as { visit?: string } | null)?.visit ?? "first" };
}

const Context = createContext<{ place: Place; go: (to: string, options?: { replace?: boolean; quiet?: boolean }) => void }>(null!);

export const usePlace = () => use(Context);

export function Router({ children }: { children: ReactNode }) {
  const [place, setPlace] = useState(here);

  useEffect(() => {
    history.scrollRestoration = "manual";
    const back = () => startTransition(() => setPlace(here()));
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);

  const value = useMemo(
    () => ({
      place,
      go(to: string, { replace = false, quiet = false } = {}) {
        spots.set(place.visit, window.scrollY);
        const visit = quiet ? place.visit : Math.random().toString(36).slice(2);
        // Another view of the same page, such as the offers for a trait, opens where the reader already is.
        if (to.startsWith(`${place.path}?`)) spots.set(visit, window.scrollY);
        history[replace ? "replaceState" : "pushState"]({ visit }, "", BASE + to);
        startTransition(() => {
          // A filter changes the address without being a journey: the cards move, the page stays.
          if (quiet) addTransitionType("arrange");
          setPlace(here());
        });
      },
    }),
    [place],
  );

  useEffect(() => {
    const save = () => spots.set(place.visit, window.scrollY);
    window.addEventListener("scroll", save, { passive: true });
    return () => window.removeEventListener("scroll", save);
  }, [place.visit]);

  // Before the new page is painted, so that a picture flying back finds the card where it was left.
  useLayoutEffect(() => {
    jump(spots.get(place.visit) ?? 0);
  }, [place.visit]);

  return <Context value={value}>{children}</Context>;
}

/** The part of the address after the question mark, where filters are kept so that they can be shared and found again. */
export function useQuery(): [URLSearchParams, (next: Record<string, string | string[] | undefined>) => void] {
  const { place, go } = usePlace();
  return [place.query, (next) => {
    const query = new URLSearchParams(place.query);
    for (const [key, value] of Object.entries(next)) {
      query.delete(key);
      for (const one of value === undefined ? [] : [value].flat()) query.append(key, one);
    }
    go(place.path + (query.size > 0 ? `?${query}` : ""), { replace: true, quiet: true });
  }];
}

type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & { to: string };

export function Link({ to, onClick, ...rest }: LinkProps) {
  const { go } = usePlace();
  const click = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    go(to);
  };
  return <a href={BASE + to} onClick={click} {...rest} />;
}

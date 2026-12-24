import { type ReactNode, useEffect, useRef } from "react";
import { Icon } from "./bits.tsx";
import { type Panel, panel } from "./panels.ts";
import { usePlace } from "./router.tsx";

/** A panel over the page. The browser's own dialog keeps the focus inside and closes on Escape. */
export function Sheet({ name, title, className = "", children }: { name: Panel; title: string; className?: string; children: ReactNode }) {
  const open = panel.use() === name;
  const { place } = usePlace();
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!open) return dialog.current?.close();
    dialog.current?.showModal();
    // The browser would choose the first button, which is the one that closes it.
    dialog.current?.querySelector("input")?.focus();
  }, [open]);

  useEffect(() => {
    if (panel.get() === name) panel.set(undefined);
  }, [place.visit, name]);

  return (
    <dialog
      ref={dialog}
      className={`sheet ${className}`}
      aria-label={title}
      data-lenis-prevent
      onClose={() => panel.get() === name && panel.set(undefined)}
      onMouseDown={(event) => event.target === dialog.current && panel.set(undefined)}
    >
      {open && (
        <div className="sheet-body">
          <header>
            <h2>{title}</h2>
            <button type="button" className="round" aria-label="Close" onClick={() => panel.set(undefined)}><Icon name="close" /></button>
          </header>
          {children}
        </div>
      )}
    </dialog>
  );
}

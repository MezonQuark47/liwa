import { type ReactNode, useEffect, useRef, useState } from "react";
import { Icon } from "./bits.tsx";

/** A small list that opens under its button. */
export function Menu<T extends string>({ label, options, value, onChange }: { label: string; options: readonly (readonly [T, ReactNode])[]; value: T; onChange: (value: T) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (event: Event) => !box.current?.contains(event.target as Node) && setOpen(false);
    const press = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
      const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
      if (!step) return;
      event.preventDefault();
      const items = [...box.current!.querySelectorAll<HTMLElement>("li button")];
      items[(items.indexOf(document.activeElement as HTMLElement) + step + items.length) % items.length]?.focus();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", press);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", press);
    };
  }, [open]);

  return (
    <div ref={box} className={`menu ${open ? "open" : ""}`}>
      <button type="button" aria-expanded={open} aria-label={label} onClick={() => setOpen(!open)}>
        {options.find(([key]) => key === value)?.[1]} <Icon name="down" />
      </button>
      <ul inert={!open}>
        {options.map(([key, name]) => (
          <li key={key}>
            <button type="button" aria-pressed={key === value} onClick={() => { onChange(key); setOpen(false); }}>{name}{key === value && <Icon name="check" />}</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

const DENSITIES = [["large", 2], ["medium", 3], ["small", 4]] as const;
export type Density = (typeof DENSITIES)[number][0];

export function DensityPicker({ value, onChange }: { value: Density; onChange: (value: Density) => void }) {
  return (
    <div className="densities" role="group" aria-label="Size of the pictures">
      {DENSITIES.map(([key, n]) => (
        <button key={key} type="button" aria-label={key} aria-pressed={key === value} onClick={() => onChange(key)}>
          <svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden>
            {Array.from({ length: n * n }, (_, i) => {
              const size = (16 - (n - 1) * 1.6) / n;
              return <rect key={i} x={(i % n) * (size + 1.6)} y={Math.floor(i / n) * (size + 1.6)} width={size} height={size} />;
            })}
          </svg>
        </button>
      ))}
    </div>
  );
}

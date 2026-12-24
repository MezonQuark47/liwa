import { type ReactNode, useId } from "react";
import { coins } from "./words.ts";

/** One of a few, as a row of buttons. */
export function Choice<T extends string | number>({ label, options, value, onChange }: {
  label?: string;
  options: readonly (readonly [T, ReactNode])[];
  value: T | undefined;
  onChange: (value: T) => void;
}) {
  return (
    <div className="choice" role="group" aria-label={label}>
      {options.map(([key, name]) => (
        <button key={key} type="button" aria-pressed={key === value} onClick={() => onChange(key)}>{name}</button>
      ))}
    </div>
  );
}

interface AmountProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hints?: [name: string, amount: bigint][];
  autoFocus?: boolean;
  children?: ReactNode;
}

export function Amount({ label, value, onChange, hints = [], autoFocus, children }: AmountProps) {
  const id = useId();
  return (
    <div className="amount">
      <label htmlFor={id}>{label}</label>
      <div className="amount-box">
        <input
          id={id} inputMode="decimal" autoComplete="off" placeholder="0" value={value} autoFocus={autoFocus}
          onChange={(event) => /^\d*[.,]?\d*$/.test(event.target.value) && onChange(event.target.value)}
        />
        <span>ADI</span>
      </div>
      {hints.length > 0 && (
        <div className="hints">
          {hints.map(([name, amount]) => (
            <button key={name} type="button" onClick={() => onChange(coins(amount).replaceAll(",", ""))}>{name} <b>{coins(amount)}</b></button>
          ))}
        </div>
      )}
      {children}
    </div>
  );
}

export function Field({ label, note, children }: { label: string; note?: ReactNode; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {note && <small>{note}</small>}
    </label>
  );
}

export const LASTS = [[1, "1 day"], [3, "3 days"], [7, "7 days"], [30, "30 days"], [180, "6 months"]] as const;
export const until = (days: number) => Math.floor(Date.now() / 1000) + days * 86_400 - 60;

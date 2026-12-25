import type { Trait } from "../../market/cards.ts";
import type { Collection } from "../../market/state.ts";
import { Icon } from "../../ui/bits.tsx";
import { Choice, Field } from "../../ui/fields.tsx";

/** What belongs to a single piece: its traits, and the collection it goes into. */
export interface Setting {
  traits: Trait[];
  /** An address, or "new". */
  target: string;
  name: string;
  about: string;
  royalty: number;
}

const BLANK = { name: "", value: "" };
export const FIRST_SETTING: Setting = { traits: [BLANK], target: "new", name: "", about: "", royalty: 5 };

export function OneForm({ setting, mine, into, onChange }: { setting: Setting; mine: Collection[]; into?: Collection; onChange: (setting: Setting) => void }) {
  const set = (change: Partial<Setting>) => onChange({ ...setting, ...change });
  const { traits } = setting;
  const write = (at: number, change: Partial<Trait>) => set({ traits: traits.map((t, i) => (i === at ? { ...t, ...change } : t)) });
  return (
    <>
      <fieldset className="traits-edit">
        <legend>Traits</legend>
        {traits.map((trait, i) => (
          <div key={i}>
            <input aria-label="Trait" value={trait.name} maxLength={40} placeholder="Colour" onChange={(event) => write(i, { name: event.target.value })} />
            <input aria-label="Value" value={trait.value} maxLength={60} placeholder="Indigo" onChange={(event) => write(i, { value: event.target.value })} />
            <button type="button" className="round small" aria-label="Remove" onClick={() => set({ traits: traits.length > 1 ? traits.filter((_, k) => k !== i) : [BLANK] })}><Icon name="close" /></button>
          </div>
        ))}
        {traits.length < 8 && <button type="button" className="text-button" onClick={() => set({ traits: [...traits, BLANK] })}><Icon name="plus" /> Another one</button>}
      </fieldset>
      <div className="field">
        <span>Collection</span>
        <Choice options={[["new", "A new one"], ...mine.map((c) => [c.address, c.name] as const)]} value={into?.address ?? "new"} onChange={(target) => set({ target })} />
      </div>
      {!into && (
        <div className="new-set">
          <Field label="Its name"><input value={setting.name} maxLength={60} onChange={(event) => set({ name: event.target.value })} placeholder="Notes from the oasis" /></Field>
          <Field label="What it is about"><input value={setting.about} maxLength={300} onChange={(event) => set({ about: event.target.value })} placeholder="Drawn between two sandstorms" /></Field>
          <RoyaltyChoice value={setting.royalty} onChange={(royalty) => set({ royalty })} />
        </div>
      )}
    </>
  );
}

export function RoyaltyChoice({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    <div className="field">
      <span>Your share of every later sale</span>
      <Choice options={[[0, "Nothing"], [2, "2%"], [5, "5%"], [10, "10%"]]} value={value} onChange={onChange} />
    </div>
  );
}

import { useState } from "react";
import type { Address } from "viem";
import type { Early, Terms } from "../../market/actions.ts";
import { readPerson } from "../../market/people.ts";
import type { State } from "../../market/state.ts";
import { Amount, Choice, Field, Switch } from "../../ui/fields.tsx";
import { many, readCoins } from "../../ui/words.ts";
import { RoyaltyChoice } from "./OneForm.tsx";

/** What somebody has chosen for a new edition, as it stands in the form. */
export interface Plan {
  price: string;
  copies: number;
  /** Days, or zero for until the last copy is gone. */
  runs: number;
  /** Hours from now, or zero for at once. */
  starts: number;
  each: number;
  royalty: number;
  invite: boolean;
  guests: string;
  theirs: "same" | "half" | "free";
}

export const FIRST_PLAN: Plan = { price: "", copies: 100, runs: 7, starts: 0, each: 5, royalty: 5, invite: false, guests: "", theirs: "same" };

/** One contract holds this many addresses. */
const MOST_GUESTS = 1_228;
const MOST_COPIES = 1_000_000;

function readGuests(state: State, text: string) {
  const good = new Set<Address>();
  const bad: string[] = [];
  for (const entry of text.split(/[\n,;]+/).map((part) => part.trim()).filter(Boolean)) {
    const address = readPerson(state, entry);
    if (address) good.add(address);
    else bad.push(entry);
  }
  return { good: [...good], bad };
}

/** What is still wrong with a plan, in words for the button. */
export function problemWith(state: State, plan: Plan): string | undefined {
  if (/[1-9]/.test(plan.price) && !readCoins(plan.price)) return "Check the price";
  if (plan.copies === 0 && plan.runs === 0) return "Choose when it ends";
  if (!plan.invite) return undefined;
  const { good, bad } = readGuests(state, plan.guests);
  if (bad.length > 0) return "Check the invited people";
  if (good.length === 0) return "Who is invited?";
  if (good.length > MOST_GUESTS) return "Too many invited people";
  return plan.starts === 0 ? "Choose when the others start" : undefined;
}

export function termsOf(state: State, plan: Plan): { terms: Terms; early?: Early } {
  const now = Math.floor(Date.now() / 1000);
  const from = plan.starts ? now + plan.starts * 3_600 : 0;
  const price = readCoins(plan.price) ?? 0n;
  const terms = { price, from, until: plan.runs ? (from || now) + plan.runs * 86_400 : 0, copies: plan.copies, each: plan.each };
  if (!plan.invite) return { terms };
  const theirs = { same: price, half: price / 2n, free: 0n }[plan.theirs];
  return { terms, early: { price: theirs, each: plan.each, guests: readGuests(state, plan.guests).good } };
}

export function TermsForm({ state, plan, onChange }: { state: State; plan: Plan; onChange: (plan: Plan) => void }) {
  const set = (change: Partial<Plan>) => onChange({ ...plan, ...change });
  const [typed, setTyped] = useState("");
  const { good, bad } = readGuests(state, plan.guests);
  const paid = readCoins(plan.price) !== undefined;
  return (
    <>
      <Amount label="Price of one copy" value={plan.price} onChange={(price) => set({ price })}>
        <small>{paid ? `You are paid with every copy that is taken, less ${state.fee / 100}% for the market.` : "Leave it empty, and copies are free."}</small>
      </Amount>
      <div className="field">
        <span>How many copies there can be</span>
        <div className="either">
          <Choice options={[[10, "10"], [100, "100"], [1000, "1,000"], [0, "No limit"]]} value={plan.copies} onChange={(copies) => { setTyped(""); set({ copies }); }} />
          <input
            inputMode="numeric" aria-label="Another number of copies" placeholder="Another number" value={typed}
            onChange={(event) => {
              const digits = event.target.value.replace(/\D/g, "").slice(0, 7);
              setTyped(digits);
              set({ copies: Math.min(Number(digits), MOST_COPIES) || FIRST_PLAN.copies });
            }}
          />
        </div>
      </div>
      <div className="field">
        <span>When it opens</span>
        <Choice options={[[0, "Right away"], [1, "In an hour"], [24, "Tomorrow"], [72, "In 3 days"], [168, "In a week"]]} value={plan.starts} onChange={(starts) => set({ starts })} />
      </div>
      <div className="field">
        <span>How long it runs</span>
        <Choice options={[[1, "1 day"], [3, "3 days"], [7, "7 days"], [30, "30 days"], [0, "Until the last copy"]]} value={plan.runs} onChange={(runs) => set({ runs })} />
      </div>
      <div className="field">
        <span>The most for one person</span>
        <Choice options={[[1, "1"], [5, "5"], [20, "20"], [0, "No limit"]]} value={plan.each} onChange={(each) => set({ each })} />
      </div>
      <RoyaltyChoice value={plan.royalty} onChange={(royalty) => set({ royalty })} />
      <Switch on={plan.invite} onChange={(invite) => set({ invite, starts: invite && plan.starts === 0 ? 24 : plan.starts })}>Let some people start right away, before the others</Switch>
      {plan.invite && (
        <div className="new-set">
          <Field
            label="Who they are"
            note={bad.length > 0 ? <span className="problem">Nobody is known as {bad[0]!.length > 46 ? `${bad[0]!.slice(0, 44)}…` : bad[0]}</span> : good.length > 0 ? `${many(good.length, "person", "people")} invited` : "Addresses or names, each on a line of its own"}
          >
            <textarea rows={4} spellCheck={false} value={plan.guests} onChange={(event) => set({ guests: event.target.value })} placeholder={"0x8e9E…A4de\nNight Falcon"} />
          </Field>
          {paid && (
            <div className="field">
              <span>What they pay</span>
              <Choice options={[["same", "The same"], ["half", "Half"], ["free", "Nothing"]]} value={plan.theirs} onChange={(theirs) => set({ theirs })} />
            </div>
          )}
        </div>
      )}
    </>
  );
}

import { useState } from "react";
import type { Address } from "viem";
import { useWallet } from "../chain/wallet.ts";
import { introduce } from "../market/actions.ts";
import { holderOf, keyOf } from "../market/people.ts";
import { useMarket } from "../market/store.ts";
import { allPieces } from "../market/view.ts";
import { Button } from "./bits.tsx";
import { Field } from "./fields.tsx";
import { PickOne } from "./Offers.tsx";
import { panel } from "./panels.ts";
import { Sheet } from "./Sheet.tsx";

/** The contract counts bytes, and a letter can take more than one. */
const MOST_BYTES = 600;
const SHOWN = 30;

export function AboutSheet() {
  const me = useWallet().address;
  return <Sheet name="about" title="Your page" className="side">{me && <Form key={me} me={me} />}</Sheet>;
}

function Form({ me }: { me: Address }) {
  const { state } = useMarket();
  const person = state.people.get(me);
  const [name, setName] = useState(person?.name ?? "");
  const [about, setAbout] = useState(person?.about ?? "");
  const [link, setLink] = useState(person?.link ?? "");
  const [picture, setPicture] = useState(person?.picture && `${person.picture.collection}/${person.picture.id}`);
  const [busy, setBusy] = useState(false);
  const mine = allPieces(state).filter((p) => p.owner === me);
  const clean = name.trim();
  const holder = clean ? holderOf(state, clean) : undefined;
  const bad = clean !== "" && !keyOf(clean);
  const taken = holder !== undefined && holder !== me;
  const long = new TextEncoder().encode(about).length > MOST_BYTES;

  const save = async () => {
    setBusy(true);
    if (await introduce(clean, about.trim(), link.trim(), mine.find((p) => p.key === picture))) panel.set(undefined);
    setBusy(false);
  };

  return (
    <div className="form about-form">
      <Field
        label="Name"
        note={bad ? <span className="problem">2 to 30 Latin letters and numbers, or Arabic letters, with single spaces between them</span>
          : taken ? <span className="problem">Somebody has this name, or one that reads just like it</span>
          : clean ? (holder === me ? "This is your name" : "Nobody has it yet")
          : "It is shown instead of your address. No two people can have the same."}
      >
        <input value={name} maxLength={36} onChange={(event) => setName(event.target.value)} placeholder="Night Falcon" spellCheck={false} />
      </Field>
      <Field label="About you"><textarea rows={3} maxLength={400} value={about} onChange={(event) => setAbout(event.target.value)} placeholder="A sentence or two" /></Field>
      <Field label="Link"><input value={link} maxLength={150} onChange={(event) => setLink(event.target.value)} placeholder="yourpage.com" spellCheck={false} /></Field>
      <div className="field">
        <span>Picture</span>
        {mine.length === 0 ? <small>Any piece you own can be your picture. Until then it is the patch of cloth made from your address.</small> : (
          <ul className="picks small">
            {mine.slice(0, SHOWN).map((piece) => <PickOne key={piece.key} state={state} piece={piece} on={piece.key === picture} onToggle={() => setPicture(piece.key === picture ? undefined : piece.key)} />)}
          </ul>
        )}
      </div>
      <footer className="cart-foot">
        <Button look="main" busy={busy} disabled={bad || taken || long} onClick={save}>{long ? "That is more text than fits" : "Save"}</Button>
        <p className="note">This is kept on the chain, where everybody can read it. It costs only the fee.</p>
      </footer>
    </div>
  );
}

import { type DragEvent, useEffect, useRef, useState } from "react";
import { client } from "../chain/config.ts";
import { useWallet } from "../chain/wallet.ts";
import { createAndMint, mint, openEdition } from "../market/actions.ts";
import { pathOf } from "../market/paths.ts";
import { type Packed, pack } from "../market/picture.ts";
import { peek, useMarket } from "../market/store.ts";
import { Button } from "../ui/bits.tsx";
import { Choice, Field } from "../ui/fields.tsx";
import { panel } from "../ui/panels.ts";
import { usePlace, useQuery } from "../ui/router.tsx";
import { coins } from "../ui/words.ts";
import { FIRST_SETTING, OneForm } from "./create/OneForm.tsx";
import { FIRST_PLAN, problemWith, TermsForm, termsOf } from "./create/Terms.tsx";

const DETAIL = [[1, "Light"], [2, "Good"], [3, "Best"]] as const;
/** Measured on the test network: what keeping one part of a picture takes, and everything around it. */
const GAS_PART = 5_600_000n;
const GAS_REST = 900_000n;

export function Create() {
  const { state } = useMarket();
  const { address } = useWallet();
  const { go } = usePlace();
  const [query, change] = useQuery();
  const many = query.get("as") === "edition";
  const [file, setFile] = useState<File>();
  const [detail, setDetail] = useState<number>(2);
  const [picture, setPicture] = useState<Packed>();
  const [problem, setProblem] = useState<string>();
  const [name, setName] = useState("");
  const [about, setAbout] = useState("");
  const [setting, setSetting] = useState(FIRST_SETTING);
  const [plan, setPlan] = useState(FIRST_PLAN);
  const [gasPrice, setGasPrice] = useState<bigint>();
  const [busy, setBusy] = useState(false);

  const mine = [...state.collections.values()].filter((c) => c.kind === "studio" && c.artist === address && !c.folder);
  const into = mine.find((c) => c.address === setting.target);

  useEffect(() => {
    document.title = "Create, Liwa";
    // The network asks for half as much again as it takes in the end, so this is not its own estimate.
    client.getBlock().then((block) => setGasPrice(block.baseFeePerGas ?? undefined), () => {});
  }, []);

  useEffect(() => {
    if (!file) return;
    let current = true;
    setProblem(undefined);
    pack(file, detail).then(
      (done) => (current ? setPicture((old) => { if (old) URL.revokeObjectURL(old.url); return done; }) : URL.revokeObjectURL(done.url)),
      () => current && setProblem("This file could not be read as a picture. Try a PNG, JPG, WebP, GIF or SVG."),
    );
    return () => {
      current = false;
    };
  }, [file, detail]);

  const cost = picture && gasPrice ? (GAS_PART * BigInt(picture.size)) / 24_575n * gasPrice + GAS_REST * gasPrice : undefined;
  const missing = !picture ? "Choose a picture" : !name.trim() ? "Give it a name" : many ? problemWith(state, plan) : !into && !setting.name.trim() ? "Name the collection" : undefined;

  const make = () => {
    const draft = { name: name.trim(), about: about.trim(), image: picture!.type, file: picture!.parts, traits: [] };
    if (many) {
      const { terms, early } = termsOf(state, plan);
      return openEdition(draft, plan.royalty * 100, terms, early, picture!.url);
    }
    const traits = setting.traits.map((t) => ({ name: t.name.trim(), value: t.value.trim() })).filter((t) => t.name && t.value);
    if (into) return mint(into.address, { ...draft, traits }, picture!.url);
    const symbol = setting.name.replace(/[^a-z0-9]/gi, "").slice(0, 6).toUpperCase() || "ART";
    return createAndMint({ name: setting.name.trim(), symbol, about: setting.about.trim(), cover: "", royalty: setting.royalty * 100 }, { ...draft, traits }, picture!.url);
  };

  const submit = async () => {
    if (!address) return panel.set("wallet");
    setBusy(true);
    const before = new Set(peek().collections.keys());
    const done = await make();
    setBusy(false);
    if (!done) return;
    const now = peek().collections;
    const home = into && !many ? now.get(into.address) : [...now.values()].find((c) => !before.has(c.address) && c.artist === address);
    if (home) go(many ? pathOf(home) : `${pathOf(home)}/${home.pieces.size}`);
  };

  return (
    <div className="create page">
      <Drop picture={picture} busy={file !== undefined && !picture && !problem} onFile={setFile} />
      <div className="create-words">
        <h1>Make something</h1>
        <p className="lead">The picture itself goes on the chain, not a link to it. It stays for as long as the chain does.</p>
        <Choice label="What to make" options={[["one", "One of a kind"], ["edition", "Many copies"]] as const} value={many ? "edition" : "one"} onChange={(as) => change({ as: as === "edition" ? as : undefined })} />
        {problem && <p className="problem">{problem}</p>}
        <Field label="Name"><input value={name} maxLength={80} onChange={(event) => setName(event.target.value)} placeholder="Evening at the well" /></Field>
        <Field label="About it"><textarea value={about} rows={3} maxLength={600} onChange={(event) => setAbout(event.target.value)} placeholder="Two or three sentences are plenty" /></Field>
        {many ? <TermsForm state={state} plan={plan} onChange={setPlan} /> : <OneForm setting={setting} mine={mine} into={into} onChange={setSetting} />}
        <div className="field">
          <span>Detail of the picture</span>
          <Choice options={DETAIL} value={detail as 2} onChange={setDetail} />
          <small>{picture ? `${Math.round(picture.size / 1024)} KB${picture.wide ? `, ${picture.wide} pixels wide` : ", kept as it is"}` : "More detail takes more space on the chain, and costs more."}</small>
        </div>
        <div className="create-foot">
          <p><span>Costs about</span> <strong>{cost === undefined ? "…" : coins(cost)} <i>ADI</i></strong></p>
          <Button look="main" busy={busy} disabled={address !== undefined && missing !== undefined} onClick={submit}>{!address ? "Connect a wallet" : missing ?? (many ? "Open the edition" : "Mint it")}</Button>
        </div>
      </div>
    </div>
  );
}

function Drop({ picture, busy, onFile }: { picture?: Packed; busy: boolean; onFile: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const drop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    const [file] = event.dataTransfer.files;
    if (file) onFile(file);
  };
  return (
    <div className={`drop ${over ? "over" : ""} ${picture ? "full" : ""}`} onDragOver={(event) => { event.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
      <button type="button" onClick={() => input.current?.click()}>
        {picture ? <img src={picture.url} alt="Your picture as it will look on the chain" /> : (
          <span><strong>{busy ? "Making it fit" : "Drop a picture here"}</strong><small>or click to choose one</small></span>
        )}
      </button>
      {picture && <p>This is exactly what goes on the chain. Click to choose another.</p>}
      <input ref={input} type="file" accept="image/*" hidden onChange={(event) => { const [file] = event.target.files!; if (file) onFile(file); event.target.value = ""; }} />
    </div>
  );
}

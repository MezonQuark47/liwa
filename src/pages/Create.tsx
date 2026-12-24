import { type DragEvent, useEffect, useRef, useState } from "react";
import { client } from "../chain/config.ts";
import { useWallet } from "../chain/wallet.ts";
import { createAndMint, mint } from "../market/actions.ts";
import { pathOf } from "../market/paths.ts";
import { type Packed, pack } from "../market/picture.ts";
import { peek, useMarket } from "../market/store.ts";
import { Button, Icon } from "../ui/bits.tsx";
import { Choice, Field } from "../ui/fields.tsx";
import { panel } from "../ui/panels.ts";
import { usePlace } from "../ui/router.tsx";
import { coins } from "../ui/words.ts";

const DETAIL = [[1, "Light"], [2, "Good"], [3, "Best"]] as const;
/** Measured on the test network: what keeping one part of a picture takes, and everything around it. */
const GAS_PART = 5_600_000n;
const GAS_REST = 900_000n;

export function Create() {
  const { state } = useMarket();
  const { address } = useWallet();
  const { go } = usePlace();
  const [file, setFile] = useState<File>();
  const [detail, setDetail] = useState<number>(2);
  const [picture, setPicture] = useState<Packed>();
  const [problem, setProblem] = useState<string>();
  const [name, setName] = useState("");
  const [about, setAbout] = useState("");
  const [traits, setTraits] = useState([{ name: "", value: "" }]);
  const [target, setTarget] = useState("new");
  const [set, setSet] = useState({ name: "", about: "", royalty: 5 });
  const [gasPrice, setGasPrice] = useState<bigint>();
  const [busy, setBusy] = useState(false);

  const mine = [...state.collections.values()].filter((c) => c.kind === "studio" && c.artist === address && !c.folder);
  const into = mine.find((c) => c.address === target);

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
  const missing = !picture ? "Choose a picture" : !name.trim() ? "Give it a name" : !into && !set.name.trim() ? "Name the collection" : undefined;

  const submit = async () => {
    if (!address) return panel.set("wallet");
    setBusy(true);
    const draft = {
      name: name.trim(), about: about.trim(), image: picture!.type, file: picture!.parts,
      traits: traits.map((t) => ({ name: t.name.trim(), value: t.value.trim() })).filter((t) => t.name && t.value),
    };
    const before = new Set(peek().collections.keys());
    const symbol = set.name.replace(/[^a-z0-9]/gi, "").slice(0, 6).toUpperCase() || "ART";
    const done = into
      ? await mint(into.address, draft, picture!.url)
      : await createAndMint({ name: set.name.trim(), symbol, about: set.about.trim(), cover: "", royalty: set.royalty * 100 }, draft, picture!.url);
    setBusy(false);
    if (!done) return;
    const home = into ? peek().collections.get(into.address) : [...peek().collections.values()].find((c) => !before.has(c.address) && c.artist === address);
    if (home) go(`${pathOf(home)}/${home.pieces.size}`);
  };

  return (
    <div className="create page">
      <Drop picture={picture} busy={file !== undefined && !picture && !problem} onFile={setFile} />
      <div className="create-words">
        <h1>Make something</h1>
        <p className="lead">The picture itself goes on the chain, not a link to it. It stays for as long as the chain does.</p>
        {problem && <p className="problem">{problem}</p>}
        <Field label="Name"><input value={name} maxLength={80} onChange={(event) => setName(event.target.value)} placeholder="Evening at the well" /></Field>
        <Field label="About it"><textarea value={about} rows={3} maxLength={600} onChange={(event) => setAbout(event.target.value)} placeholder="Two or three sentences are plenty" /></Field>
        <fieldset className="traits-edit">
          <legend>Traits</legend>
          {traits.map((trait, i) => (
            <div key={i}>
              <input aria-label="Trait" value={trait.name} maxLength={40} placeholder="Colour" onChange={(event) => setTraits(traits.map((t, k) => (k === i ? { ...t, name: event.target.value } : t)))} />
              <input aria-label="Value" value={trait.value} maxLength={60} placeholder="Indigo" onChange={(event) => setTraits(traits.map((t, k) => (k === i ? { ...t, value: event.target.value } : t)))} />
              <button type="button" className="round small" aria-label="Remove" onClick={() => setTraits(traits.length > 1 ? traits.filter((_, k) => k !== i) : [{ name: "", value: "" }])}><Icon name="close" /></button>
            </div>
          ))}
          {traits.length < 8 && <button type="button" className="text-button" onClick={() => setTraits([...traits, { name: "", value: "" }])}><Icon name="plus" /> Another one</button>}
        </fieldset>
        <div className="field">
          <span>Collection</span>
          <Choice options={[["new", "A new one"], ...mine.map((c) => [c.address, c.name] as const)]} value={into?.address ?? "new"} onChange={setTarget} />
        </div>
        {!into && (
          <div className="new-set">
            <Field label="Its name"><input value={set.name} maxLength={60} onChange={(event) => setSet({ ...set, name: event.target.value })} placeholder="Notes from the oasis" /></Field>
            <Field label="What it is about"><input value={set.about} maxLength={300} onChange={(event) => setSet({ ...set, about: event.target.value })} placeholder="Drawn between two sandstorms" /></Field>
            <div className="field">
              <span>Your share of every later sale</span>
              <Choice options={[[0, "Nothing"], [2, "2%"], [5, "5%"], [10, "10%"]] as const} value={set.royalty as 5} onChange={(royalty) => setSet({ ...set, royalty })} />
            </div>
          </div>
        )}
        <div className="field">
          <span>Detail of the picture</span>
          <Choice options={DETAIL} value={detail as 2} onChange={setDetail} />
          <small>{picture ? `${Math.round(picture.size / 1024)} KB${picture.wide ? `, ${picture.wide} pixels wide` : ", kept as it is"}` : "More detail takes more space on the chain, and costs more."}</small>
        </div>
        <div className="create-foot">
          <p><span>Costs about</span> <strong>{cost === undefined ? "…" : coins(cost)} <i>ADI</i></strong></p>
          <Button look="main" busy={busy} disabled={address !== undefined && missing !== undefined} onClick={submit}>{!address ? "Connect a wallet" : missing ?? "Mint it"}</Button>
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

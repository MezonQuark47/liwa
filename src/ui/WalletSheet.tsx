import { type Address, getAddress } from "viem";
import { chain, FAUCET } from "../chain/config.ts";
import { connect, disconnect, toOurChain, useWallet } from "../chain/wallet.ts";
import { collect } from "../market/actions.ts";
import { useMarket } from "../market/store.ts";
import { personPath } from "../market/people.ts";
import { Button, Copy, Icon, Price } from "./bits.tsx";
import { panel } from "./panels.ts";
import { Face } from "./people.tsx";
import { Link } from "./router.tsx";
import { Sheet } from "./Sheet.tsx";
import { coins, short } from "./words.ts";

export function WalletSheet() {
  const { address } = useWallet();
  return (
    <Sheet name="wallet" title={address ? "Your wallet" : "Connect a wallet"} className="side">
      {address ? <Mine /> : <Choose />}
    </Sheet>
  );
}

function Choose() {
  const { wallets, asking, problem } = useWallet();
  if (wallets.length === 0) {
    return (
      <div className="sheet-empty">
        <p>There is no wallet in this browser yet. A wallet is an extension that keeps your coins and signs for you.</p>
        <a className="button main" href="https://ethereum.org/wallets/find-wallet/" target="_blank" rel="noreferrer">Find a wallet <Icon name="out" /></a>
        <p className="note">Install one, then come back and reload this page.</p>
      </div>
    );
  }
  return (
    <div className="wallets">
      {wallets.map((wallet) => (
        <button key={wallet.id} type="button" className={asking === wallet.id ? "asking" : ""} disabled={asking !== undefined} onClick={() => void connect(wallet).then(() => panel.set(undefined), () => {})}>
          {wallet.icon ? <img src={wallet.icon} alt="" width={36} height={36} /> : <span className="wallet-blank" />}
          <strong>{wallet.name}</strong>
          <span className="quiet">{asking === wallet.id ? "Answer in your wallet" : "Connect"}</span>
        </button>
      ))}
      {problem && <p className="problem">{problem}</p>}
      <p className="note">Liwa runs on {chain.name}. Your wallet will ask to add the network the first time. Coins here are for trying things out and cost nothing.</p>
    </div>
  );
}

function Mine() {
  const { address, balance, chainId, wallet } = useWallet();
  const { state } = useMarket();
  const person = state.people.get(address!);
  const page = personPath(state, address!);
  const owed = [...state.owed].filter(([key]) => key.endsWith(`/${address}`)).map(([key, amount]) => ({ holder: key.split("/")[0] as Address, amount }));
  const poor = balance !== undefined && balance < 10n ** 17n;
  return (
    <div className="mine">
      <div className="mine-top">
        <Face address={address!} size={72} />
        <div>
          {person?.name && <strong>{person.name}</strong>}
          <Copy text={getAddress(address!)}>{short(address!)} <Icon name="copy" /></Copy>
          <strong className="mine-balance">{balance === undefined ? "…" : coins(balance)} <i>ADI</i></strong>
          <span className="quiet">{wallet?.name}</span>
        </div>
      </div>
      {chainId !== chain.id && (
        <div className="callout">
          <p>Your wallet is on another network.</p>
          <Button look="main" onClick={() => void toOurChain().catch(() => {})}>Switch to {chain.name}</Button>
        </div>
      )}
      {owed.map(({ holder, amount }) => (
        <div key={holder} className="callout">
          <p>The market is holding <Price value={amount} /> for you, because your wallet could not take it at the time.</p>
          <Button look="main" onClick={() => void collect(holder, address!)}>Collect it</Button>
        </div>
      ))}
      <div className={poor ? "callout" : "callout calm"}>
        <p>{poor ? "You need a little ADI to buy and to pay fees." : "Out of coins? The faucet gives more every day."} It is free on this test network.</p>
        <a className={`button ${poor ? "main" : "quiet"}`} href={FAUCET} target="_blank" rel="noreferrer">Get free ADI <Icon name="out" /></a>
      </div>
      <nav className="mine-links">
        <Link to={page}>My pieces</Link>
        <Link to={`${page}?show=liked`}>What I like</Link>
        <Link to={`${page}?show=offers`}>My offers</Link>
        <button type="button" onClick={() => panel.set("about")}>{person?.name ? "My name and page" : "Choose a name"}</button>
        <Link to="/create">Create something</Link>
        <button type="button" onClick={() => { disconnect(); panel.set(undefined); }}>Disconnect</button>
      </nav>
    </div>
  );
}

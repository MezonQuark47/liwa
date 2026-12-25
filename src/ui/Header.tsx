import { useEffect, useState } from "react";
import { useWallet } from "../chain/wallet.ts";
import { useCart } from "../market/cart.ts";
import { Icon } from "./bits.tsx";
import { Bell } from "./NewsSheet.tsx";
import { panel } from "./panels.ts";
import { Face } from "./people.tsx";
import { Link, usePlace } from "./router.tsx";
import { coins, short } from "./words.ts";

const PLACES = [
  ["/explore", "Explore"],
  ["/collections", "Collections"],
  ["/editions", "Editions"],
  ["/activity", "Activity"],
  ["/weave", "Weave"],
  ["/create", "Create"],
] as const;

/** Out of the way while reading on, back with the first move upwards. */
function useTucked() {
  const [tucked, setTucked] = useState(false);
  const [over, setOver] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    const look = () => {
      const y = window.scrollY;
      setOver(y > (document.querySelector<HTMLElement>(".collection-head")?.offsetHeight ?? 150) - 90);
      if (Math.abs(y - last) < 6) return;
      setTucked(y > last && y > 240);
      last = y;
    };
    window.addEventListener("scroll", look, { passive: true });
    return () => window.removeEventListener("scroll", look);
  }, []);
  return `${tucked ? "tucked" : ""} ${over ? "over" : ""}`;
}

export function Header() {
  const { place } = usePlace();
  const { address, balance } = useWallet();
  const cart = useCart();
  const tucked = useTucked();
  return (
    <header className={`header ${tucked}`}>
      <Link to="/" className="brand" aria-label="Liwa, home">
        <span>Liwa</span>
        <span lang="ar">ليوا</span>
      </Link>
      <nav>
        {PLACES.map(([to, name]) => (
          <Link key={to} to={to} aria-current={place.path.startsWith(to) ? "page" : undefined}>{name}</Link>
        ))}
      </nav>
      <div className="header-end">
        <button type="button" className="find" aria-label="Search" onClick={() => panel.set("search")}>
          <Icon name="search" />
          <span>Search</span>
          <kbd>Ctrl K</kbd>
        </button>
        {address && <Bell me={address} />}
        <button type="button" className="round" aria-label={`Cart, ${cart.length} pieces`} onClick={() => panel.set("cart")}>
          <Icon name="basket" />
          {cart.length > 0 && <b key={cart.length} className="count">{cart.length}</b>}
        </button>
        <button type="button" className={`purse ${address ? "on" : ""}`} onClick={() => panel.set("wallet")}>
          {address ? (
            <>
              <span>{balance === undefined ? short(address) : <>{coins(balance)} <i>ADI</i></>}</span>
              <Face address={address} size={26} />
            </>
          ) : (
            "Connect wallet"
          )}
        </button>
      </div>
    </header>
  );
}

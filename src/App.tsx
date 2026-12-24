import { useEffect, ViewTransition } from "react";
import type { Address } from "viem";
import { isAddress } from "viem";
import { Light } from "./light/Light.tsx";
import { ActivityPage } from "./pages/Activity.tsx";
import { CollectionPage } from "./pages/CollectionPage.tsx";
import { Create } from "./pages/Create.tsx";
import { Explore } from "./pages/Explore.tsx";
import { Home } from "./pages/Home.tsx";
import { ItemPage } from "./pages/Item.tsx";
import { Profile } from "./pages/Profile.tsx";
import { Footer } from "./pages/sections.tsx";
import { Weave } from "./pages/Weave.tsx";
import { Empty } from "./ui/bits.tsx";
import { CartSheet } from "./ui/CartSheet.tsx";
import { Header } from "./ui/Header.tsx";
import { Jobs } from "./ui/Jobs.tsx";
import { Link, Router, usePlace } from "./ui/router.tsx";
import { SearchSheet } from "./ui/SearchSheet.tsx";
import { WalletSheet } from "./ui/WalletSheet.tsx";

export function App() {
  return (
    <Router>
      <Site />
    </Router>
  );
}

function Site() {
  const { place } = usePlace();
  return (
    <>
      <Light />
      <Header />
      <main>
        <ViewTransition key={place.path} enter={{ onward: "none", backward: "none", default: "page-in" }} exit={{ onward: "none", backward: "none", default: "page-out" }} default="none">
          <div className="stage">
            <Page path={place.path} />
            <Footer />
          </div>
        </ViewTransition>
      </main>
      <CartSheet />
      <SearchSheet />
      <WalletSheet />
      <Jobs />
    </>
  );
}

function Page({ path }: { path: string }) {
  const [first, second, third] = path.split("/").filter(Boolean);
  if (!first) return <Home />;
  if (first === "explore") return <Explore />;
  if (first === "activity") return <ActivityPage />;
  if (first === "weave") return <Weave />;
  if (first === "create") return <Create />;
  if (first === "c" && second && third) return <ItemPage slug={second} id={third} />;
  if (first === "c" && second) return <CollectionPage slug={second} />;
  if (first === "u" && second && isAddress(second, { strict: false })) return <Profile address={second.toLowerCase() as Address} />;
  return <Lost />;
}

function Lost() {
  useEffect(() => {
    document.title = "Nothing here, Liwa";
  }, []);
  return <Empty title="Nothing but sand here"><p>There is no page at this address.</p><Link to="/" className="button main">Back to the oasis</Link></Empty>;
}

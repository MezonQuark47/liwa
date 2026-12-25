import { useEffect, useState } from "react";
import type { Address } from "viem";
import { client } from "../chain/config.ts";

const lists = new Map<Address, Promise<Address[]>>();

/** The invited addresses of an edition, which are kept one after the other as the code of a contract. */
function guestsOf(place: Address): Promise<Address[]> {
  let list = lists.get(place);
  if (!list) {
    list = client.getCode({ address: place }).then((code) => ((code ?? "0x").slice(4).match(/.{40}/g) ?? []).map((a) => `0x${a.toLowerCase()}` as Address));
    list.catch(() => lists.delete(place));
    lists.set(place, list);
  }
  return list;
}

/** Where somebody stands on the list, which the contract wants to be told. Undefined for everybody else. */
export function useSeat(place: Address | undefined, me: Address | undefined): number | undefined {
  const [seat, setSeat] = useState<number>();
  useEffect(() => {
    setSeat(undefined);
    if (!place || !me) return;
    let current = true;
    guestsOf(place).then((list) => current && list.includes(me) && setSeat(list.indexOf(me)), () => {});
    return () => {
      current = false;
    };
  }, [place, me]);
  return seat;
}

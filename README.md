# Liwa

An NFT marketplace for ADI Chain. The light on its pages follows the real sun over Abu Dhabi. It falls through a carved screen and a palm, moves on with the hours, and after sunset a lamp is lit.

![The home page over the course of one day](docs/day.webp)

**[Open Liwa](https://mezonquark47.github.io/liwa/)**

It runs on ADI Chain Testnet. Everything in it is paid with test coins, which [the faucet](https://faucet.ab.testnet.adifoundation.ai) gives away.

## What you can do

- **Buy** one piece, or a whole cart in a single transaction. If somebody else was faster with one of them, the rest still goes through and the change comes back.
- **Sell** at a fixed price, or in an auction whose clock starts with the first bid. A bid in the last ten minutes adds time.
- **Make an offer** for one piece, or for any piece of a collection. The money waits in the contract and can be taken back at any time.
- **Create.** The picture itself goes on the chain, up to 72 KB of it, and comes back out as an ordinary token that wallets and explorers can read.
- **Weave a Sadu.** A contract draws a thousand cloths thread by thread, in the manner of Bedouin weaving. Taking one is free.

![A piece whose picture is kept on the chain](docs/piece.webp)

![Everything for sale](docs/explore.webp)

![The loom](docs/weave.webp)

## How it works

There is no server and no database. The site is a folder of static files on GitHub Pages.

The browser asks an ADI node for the events of the contracts and works out owners, prices, offers and auctions from them (`src/market`). What it has read stays in IndexedDB. Once a day a snapshot goes out with the site, so that a first visit has little left to read.

All the light on a page comes from one WebGL2 shader (`src/light/wall.ts`) that is multiplied over it. Pictures are left out of the shade as soon as you point at them. The sun stands where it really stands, and the dial on the home page lets you turn it.

When you open a piece, its picture flies from the card to the page and back again. Those are React's view transitions.

## Contracts

| | | |
|---|---|---|
| [Market](https://blockscout.ab.testnet.adifoundation.ai/address/0xc84c0a9ba4a10ce7e1c6f87aeb0a2f7ecd4253c9) | Listings, carts, offers, auctions, royalties | `0xc84c0a9ba4a10ce7e1c6f87aeb0a2f7ecd4253c9` |
| [Studio](https://blockscout.ab.testnet.adifoundation.ai/address/0x84366eb2ed0ffba644547423eb1aee25bb566fb8) | Opens a collection for anybody who asks | `0x84366eb2ed0ffba644547423eb1aee25bb566fb8` |
| [Collection](https://blockscout.ab.testnet.adifoundation.ai/address/0x7970C8F057aA86fAa46b5E24228B0C4Ae4ACc773) | What every such collection is a copy of | `0x7970C8F057aA86fAa46b5E24228B0C4Ae4ACc773` |
| [Sadu](https://blockscout.ab.testnet.adifoundation.ai/address/0x8aef97825e9b6ed72b0b9ebeda14807fafab44d4) | The loom | `0x8aef97825e9b6ed72b0b9ebeda14807fafab44d4` |

The source of all four is verified on the explorer.

Some rules are fixed, for the owner too:

- The fee is 1 percent and can never be more than 5. A listing, an offer or an auction keeps the fee it started with.
- The artist gets a share of every sale, 10 percent at most.
- The owner can stop new trades. Taking back a token, an offer or a payment works even then.
- A receiver that refuses its money cannot hold up a trade. The money waits until it is collected.

There are 57 tests. Some of them trade at random for thousands of steps and check that the market always holds what it owes. Nobody has audited the contracts.

## Notes on ADI Chain Testnet

These came up while building and may save somebody else an evening.

- An `eth_call` without a gas limit stops at about ten million gas. `eth_estimateGas` has far more room, so it is the better dry run for a heavy transaction.
- A `tokenURI` that needs more than those ten million cannot be read by wallets and explorers. A picture of 72 KB took 34 million at first. It takes less than 7 now, see `contracts/src/Base64Pairs.sol`.
- `eth_gasPrice` answers with half as much again as is charged in the end. The base fee of the latest block is the better estimate.
- `eth_getLogs` looks at 10,000 blocks at most.
- One transaction can carry three contracts full of data, which is where the 72 KB come from. With a fourth it is refused.

## Run it yourself

You need Node 22.18 or newer. Foundry comes with the packages.

```
npm install
npm install --prefix contracts
npm run build --prefix contracts
```

```
npm run dev      the site on the test network
npm run local    the site on a chain of its own, with a month of trading already behind it
```

`npm run local` also offers a test wallet, so every button can be tried without an extension.

The tests:

```
npm test --prefix contracts
npm test
```

## The art

All 73 pictures were made for Liwa in Blender, by the scripts in `art/`. The typeface is Reem Kufi by Khaled Hosny.

Liwa is an oasis south-west of Abu Dhabi, where the date palms end and the Empty Quarter begins.

# Liwa

An NFT marketplace for ADI Chain. The light on its pages follows the real sun over Abu Dhabi. It falls through a carved screen and a palm, moves on with the hours, and after sunset a lamp is lit.

![The home page over the course of one day](docs/day.webp)

**[Open Liwa](https://mezonquark47.github.io/liwa/)**

It runs on ADI Chain Testnet. Everything in it is paid with test coins, which [the faucet](https://faucet.ab.testnet.adifoundation.ai) gives away.

## What you can do

- **Buy** one piece, or a whole cart in a single transaction. If somebody else was faster with one of them, the rest still goes through and the change comes back.
- **Sell** at a fixed price, or in an auction whose clock starts with the first bid. A bid in the last ten minutes adds time. Many pieces can be priced or taken off sale together, and pieces of any other ERC-721 contract can be sold here as well.
- **Make an offer** for one piece, for any piece of a collection, or for several that share a trait. The money waits in the contract and can be taken back at any time.
- **Create.** The picture itself goes on the chain, up to 72 KB of it, and comes back out as an ordinary token that wallets and explorers can read.
- **Open an edition**, one picture in many numbered copies. It can be free or have a price, and end on a day, with the last copy, or both. Invited people may start before the others.
- **Weave a Sadu.** A contract draws a thousand cloths thread by thread, in the manner of Bedouin weaving. Taking one is free.
- **Look closer.** Every collection shows its prices over time, how rare each piece is, who owns the most, and everything that has happened in it.
- **Take a name** and a picture, so that others see more than an address.

![Everything for sale](docs/explore.webp)

![An edition of 300 copies](docs/edition.webp)

![A month of trading in one collection, played on a chain of its own](docs/collection.webp)

![A piece whose picture is kept on the chain](docs/piece.webp)

![The loom](docs/weave.webp)

## How it works

There is no server and no database. The site is a folder of static files on GitHub Pages.

The browser asks an ADI node for the events of the contracts and works out owners, prices, offers and auctions from them (`src/market`). What it has read stays in IndexedDB. Once a day a snapshot goes out with the site, so that a first visit has little left to read. What you like is kept in your browser and nowhere else. Only for the pieces of other contracts in your wallet does the page ask the explorer, because no node keeps such a list.

A collection named in `src/hidden.json` is left out of the lists, a fake for example. Its own page still opens, and nobody is kept from trading in it.

All the light on a page comes from one WebGL2 shader (`src/light/wall.ts`) that is multiplied over it. Pictures are left out of the shade as soon as you point at them. The sun stands where it really stands, and the dial on the home page lets you turn it.

When you open a piece, its picture flies from the card to the page and back again. Those are React's view transitions.

## Contracts

| | | |
|---|---|---|
| [Market](https://blockscout.ab.testnet.adifoundation.ai/address/0xc84c0a9ba4a10ce7e1c6f87aeb0a2f7ecd4253c9) | Listings, carts, auctions, simple offers, royalties | `0xc84c0a9ba4a10ce7e1c6f87aeb0a2f7ecd4253c9` |
| [Offers](https://blockscout.ab.testnet.adifoundation.ai/address/0xf0f180230746f7586e792ae78e46699a05ed334e) | Offers for several pieces, or for those with a trait | `0xf0f180230746f7586e792ae78e46699a05ed334e` |
| [Studio](https://blockscout.ab.testnet.adifoundation.ai/address/0x84366eb2ed0ffba644547423eb1aee25bb566fb8) | Opens a collection for anybody who asks | `0x84366eb2ed0ffba644547423eb1aee25bb566fb8` |
| [Collection](https://blockscout.ab.testnet.adifoundation.ai/address/0x7970C8F057aA86fAa46b5E24228B0C4Ae4ACc773) | What every such collection is a copy of | `0x7970C8F057aA86fAa46b5E24228B0C4Ae4ACc773` |
| [Press](https://blockscout.ab.testnet.adifoundation.ai/address/0x0feb3f9dd14a80dd99406d47492691898e6c2d17) | Opens an edition for anybody who asks | `0x0feb3f9dd14a80dd99406d47492691898e6c2d17` |
| [Edition](https://blockscout.ab.testnet.adifoundation.ai/address/0xa473384E97891b094Dc52E4C4508c4a8E9ba9F90) | What every edition is a copy of | `0xa473384E97891b094Dc52E4C4508c4a8E9ba9F90` |
| [Sadu](https://blockscout.ab.testnet.adifoundation.ai/address/0x8aef97825e9b6ed72b0b9ebeda14807fafab44d4) | The loom | `0x8aef97825e9b6ed72b0b9ebeda14807fafab44d4` |
| [Names](https://blockscout.ab.testnet.adifoundation.ai/address/0xd91ec19dcc8032bed251e9318e95f0b481a4d5e0) | Names, pictures and links of people | `0xd91ec19dcc8032bed251e9318e95f0b481a4d5e0` |

The source of all eight is verified on the explorer.

Some rules are fixed, for the owner too:

- The fee is 1 percent and can never be more than 5. A listing, an offer, an auction or an edition keeps the fee it started with.
- The artist gets a share of every sale, 10 percent at most.
- The owner can stop new trades. Taking back a token, an offer or a payment works even then.
- A receiver that refuses its money cannot hold up a trade. The money waits until it is collected.
- The terms of an edition never change after it has opened. The artist can only end it early.
- Names that read alike, such as Liwa, LIWA and l1wa, count as the same one. A name is all Latin or all Arabic.

There are 95 tests for the contracts. Some of them trade at random for thousands of steps and check that the money held is always the money owed. Nine more let twelve days of trading pass on a local chain and check that the site reads all of it right. Nobody has audited the contracts.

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

All 74 pictures were made for Liwa in Blender, by the scripts in `art/`. The typeface is Reem Kufi by Khaled Hosny.

Liwa is an oasis south-west of Abu Dhabi, where the date palms end and the Empty Quarter begins.

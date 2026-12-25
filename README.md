<div align="center">

<img width="100%" alt="GiwaBets: the last numbers on a roof of tiles, and the question Even or odd?" src="docs/screens/home.png" />

# GiwaBets

**Even or odd? Guess the next number and get double. Free, fully on-chain, on GIWA Sepolia.**

You play with GBETS, a free game coin, on what a coming GIWA block will hold. The block's number is fixed before anyone bets, the contract works the results out and pays the winners, and anyone can check them.

[![Live App](https://img.shields.io/badge/App-giwabets.fun-000000?style=for-the-badge&logoColor=white)](https://giwabets.fun/)
[![Explorer](https://img.shields.io/badge/Explorer-sepolia--explorer.giwa.io-3f8fe0?style=for-the-badge)](https://sepolia-explorer.giwa.io/)

</div>

---

## 📸 The site

The roof at the top is the scoreboard. Its tiles turn over to show the last numbers, the clock and the next number.

| Guess right | Pick the exact number |
|---|---|
| <img alt="The number 76 on the roof: You were right!" src="docs/screens/right.png" /> | <img alt="A hundred small tiles with the numbers 0 to 99" src="docs/screens/exact-number.png" /> |
| **PvP: 30 tiles, one number** | **10,000 free coins in three steps** |
| <img alt="The PvP ring with one player waiting for an opponent" src="docs/screens/pvp.png" /> | <img alt="Connect a wallet, have 0.01 test ETH, take your coins" src="docs/screens/free-coins.png" /> |

<img width="100%" alt="GiwaBets on a phone" src="docs/screens/phone.png" />

---

## ✨ How it works

1. **Mint once.** A wallet that holds 0.01 test ETH on GIWA Sepolia can mint 10,000 GBETS for free, one time. The ETH stays in the wallet.
2. **Bet 1 GBETS at a time.** There is no fee. ETH is only used for gas.
3. **The contract pays the odds.** A right answer pays as many GBETS as there are equally likely answers: 2 where there are two sides, up to 100. Nobody has to bet against you, so you can play alone.
4. **Every bet earns 10 GBP** (GiwaBets Points), won or lost. They decide the leaderboard.

GBETS and GBP can't be sent, sold, bought or exchanged for anything. They are game points on a testnet.

In **PvP** you play other people for test ETH instead: 30 tiles, one number.

---

## 🎮 The 8 games

All of them read the round's **target block**, the one made in the round's last second.

The website uses plain names for people who have never seen a blockchain, and calls GBETS coins, GBP points and a line a limit. The contract has the names in the second column.

| On the site | In the contract | Question | A win pays |
|---|---|---|---|
| **Even or odd** | Coin Flip | Is the hash even or odd? Shown as `hash mod 100` | 2 |
| **High or low** | Hi-Lo | Is its last hex digit 0 to 7 or 8 to 15? | 2 |
| **Busy or quiet** | Txn Over/Under | Does the block hold more transactions than the round's line? | 2 |
| **Heavy or light** | Gas Over/Under | Does the block use more gas than the round's line? | 2 |
| **Close guess** | Closest | Within 62 of `hash mod 1000`, where 999 and 0 are neighbours | 8 |
| **Lucky number** | Lucky Digit | Which number from 0 to 15 is the last hex digit? | 16 |
| **Perfect block** | Perfect Block | Which of 50 blocks wins? Number `hash mod 50 + 1`, counted from the target block | 50 |
| **Exact number** | Number 0-99 | `hash mod 100` | 100 |

Every game can be tried without a wallet: the guess is fixed first, and a block that is made about 6 seconds later answers it.

**The lines.** Traffic on GIWA changes a lot during a day, so Txn and Gas Over/Under have a new line in every round: the value that splits the last 10 minutes of blocks in half when the round opens. It is stored in the contract and never changes after that. Replayed over real blocks from 21 to 23 December 2026, over won 48.9% of 1,072 gas rounds and 50.3% of 591 transaction rounds.

---

## ⚔️ PvP: 30 tiles, one number

Players put test ETH on tiles 1 to 30. [drand](https://drand.love)'s public random number picks the tile, and the players on it win from all the others.

- **A round needs two players.** It waits until a second one joins, then runs for 60 seconds. Whoever is still alone can take the ETH back.
- **The number can't be known.** Which drand round decides is fixed when the round starts to run: the first one that comes at least 8 seconds after it closes. The contract checks drand's BLS signature itself (EIP-2537), so anybody may hand the number in. The tile is `number % 30 + 1`. One limit: GIWA's blocks run a second or two behind real time, which is what the 8 seconds are for. If GIWA itself stood still during a round and caught up later, the number could be out before that round's bets close.
- **Nobody on the tile?** Everybody gets everything back.
- **A tile wins what it can match.** From every other tile it takes at most as much as it holds itself, and the rest goes back, so a tiny bet can't take a big one. 1 ETH on tile 5 against 0.1 ETH on tile 10: tile 5 drawn pays 1.095 ETH, tile 10 drawn pays 0.195 ETH and 0.9 ETH goes back.
- **The fee is 5% of what is won from others.** Half of it goes into the Bonanza pot. 1 in 20 winning rounds is a Bonanza and adds the pot to the win, up to doubling it.
- **Every tenth round a player is in** earns a Mystery Box with 5 to 500 GBP, three a day at most.

How it all works, with a calculator: [giwabets.fun/about](https://giwabets.fun/about).

---

## 📜 Contracts (GIWA Sepolia, chain ID `91342`)

The site, the engine and the leaderboard read the addresses from [`shared/gbets.json`](shared/gbets.json).

| Contract | Address | Source | What it does |
|---|---|---|---|
| **GBETS** | [`0xe86FbdfD85a06E504A876A76b3772B140742B50D`](https://sepolia-explorer.giwa.io/address/0xe86FbdfD85a06E504A876A76b3772B140742B50D) | [`contracts/Coins.sol`](contracts/Coins.sol) | the coin: `mint()` once per wallet, `minters()`, `latestMints()` |
| **GBP** | [`0x8663F4AEc31ADAD052e9149BcAA14990fe83b5B5`](https://sepolia-explorer.giwa.io/address/0x8663F4AEc31ADAD052e9149BcAA14990fe83b5B5) | [`contracts/Coins.sol`](contracts/Coins.sol) | the points: `earned(wallet)` is what ranks a wallet |
| **GiwaBetsGames** | [`0xc15608B664724E4443037765F511Dc3e0F60be35`](https://sepolia-explorer.giwa.io/address/0xc15608B664724E4443037765F511Dc3e0F60be35) | [`contracts/Games.sol`](contracts/Games.sol) | rounds, bets, results and payouts of all 8 games |
| **GiwaBetsPvp** | [`0x64eFef06fb6A4B20f5157D141b83BfA342ccBE31`](https://sepolia-explorer.giwa.io/address/0x64eFef06fb6A4B20f5157D141b83BfA342ccBE31) | [`contracts/Pvp.sol`](contracts/Pvp.sol), [`contracts/Drand.sol`](contracts/Drand.sol) | PvP: rounds, bets in ETH, the check of drand's signature, payouts, Mystery Boxes |

**Enforced by the games' contracts:** one mint per wallet, 1 GBETS per bet, one bet per game and round, no bets after a round closes, a target block that is fixed when the round opens and whose hash is checked at settlement, results worked out from that hash, payouts in the same transaction. A round that isn't settled within about two hours can be refunded by anyone (`refund(round)`).

**Done by the engine:** opening rounds, setting the two lines, and reporting the block's transaction count and gas used, which a contract can't read. Both can be compared with the explorer.

**The owner can** change how much ETH a mint needs, limit how many bets a day earn GBP, name another engine wallet, and let new contracts (an NFT, staking) give out and take the two coins. The owner can't change a round, a bet or what a win pays.

**In PvP** the engine only hands in drand's number, which anybody can do. A round that isn't drawn within two hours can't be drawn any more; then anyone can return all bets (`giveBack(round)`). The owner can take the fees, pause new bets, and change the length of a round, how the fee is split and the matching rule for rounds that start later, and the smallest bet at once. It can't touch a running round, a bet, the Bonanza pot or a payout.

Until December 2026, bets were made in test ETH on eight other contracts, which the [docs page](https://giwabets.fun/docs#contracts) lists.

---

## ⚙️ A round

```
T+0:00    The engine opens a round for all 8 games, with its two lines. It takes bets for about 15 minutes
S-0:30    Betting closes; the contract does that by itself
S         The block made in this second is the target block
S+0:02    The engine settles the round, and the contract pays the winners in the same transaction
```

Five rounds are always open, 3 minutes apart. Rounds end at second 55 of a minute: GIWA has a rush of transactions in every tenth minute, from second 0 to about 53, and second 55 sees ordinary traffic in every minute.

---

## 🏗️ What is where

```
giwabets/
├── contracts/     Coins.sol, Games.sol, Pvp.sol and Drand.sol, and contracts.json with their ABI and bytecode (node contracts/build.mjs)
├── engine/        Opens and settles rounds, draws PvP, and puts the contracts on the chain (see engine/README.md)
├── points/        Leaderboard API (see points/README.md)
├── deploy/        start-gbets.mjs, the build script for the VPS, Caddy config, and the script for old ETH rounds
├── shared/        gbets.json: the contracts' addresses, written by engine/setup.mjs; drand.js: where PvP's numbers come from
├── docs/screens/  The pictures on this page
└── src/           The website: React + TypeScript + Vite, reads everything from the contracts.
                   lib/roof.ts is the roof of turning tiles that shows the numbers
```

The site runs on one VPS: Caddy serves the build, PM2 runs the engine and the leaderboard API.

```bash
node deploy/start-gbets.mjs      # first time and after an update: contracts, engine, leaderboard and site in one go
bash deploy/deploy-vps.sh        # only build and publish the site
```

---

## 🛣️ Next

- [ ] An NFT that wallets at the top of the leaderboard can mint with their GBP
- [ ] Staking it to earn GBETS
- [ ] Mainnet migration

---

## 👨‍💻 Built By

**0xDarkSeidBull**  Solo builder.

---

## 📄 License

MIT

---

<div align="center">

Built with ❤️ on **GIWA**.

</div>

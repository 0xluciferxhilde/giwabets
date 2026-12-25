# GiwaBets round engine

`engine.mjs` opens and settles the rounds of the 8 games, and draws PvP rounds. One round holds all 8 games, so that is two transactions every 3 minutes, plus one for every PvP round. Node 20+ and the site's `node_modules` (viem) are enough.

## What it does

- Opens a round every 3 minutes and keeps five open. Betting closes 30 seconds before the end; the contract does that by itself.
- Sets the lines of Txn and Gas Over/Under when a round opens: the value that splits the last 10 minutes of blocks in half.
- Settles a round 1 to 3 seconds after its target block exists. The contract pays the first 200 bets in the same transaction; the engine sends `pay()` for the rest of a bigger round.
- Catches up after a stop. Rounds it missed are settled, and rounds that are too old for that (about 2¼ hours) are refunded.

- **PvP** (`pvp.mjs`): rounds start and close by themselves. The engine waits for drand's number, 8 to 11 seconds after a round has closed, and hands it to the contract, which checks it and pays. It pays the rest of a round with more than 60 bets, draws rounds it missed, and returns rounds that weren't drawn for two hours. If drand doesn't answer, the 8 games go on as usual.

It keeps no database: everything is read from the contracts, so it can be restarted at any time.

## First start

```bash
cd /var/www/giwabets-frontend
node deploy/start-gbets.mjs
```

That deploys and connects what is missing on the chain, starts this engine and the leaderboard in PM2, and publishes the site. It asks before it starts, and running it again carries on where it left off. After an update of the code, run it again: it restarts everything and adds new contracts.

`node engine/setup.mjs` shows what is on the chain and what is missing. `node engine/engine.mjs --watch` shows what the engine would do, without a key.

The addresses are in `shared/gbets.json`, which the site, the engine and the leaderboard all read. Setup also keeps a copy in `engine/live.json` (not in git), so checking out code that came without the addresses doesn't lead to new contracts. To really start over with new contracts, where everybody begins at zero, delete the copy and empty the addresses in `shared/gbets.json`.

## The two wallets

- **The owner** owns the contracts. Its key is only needed to set up the coins and the games, and for changing the rules below. PvP doesn't need it on the server at all: the engine's wallet puts that contract on the chain in the owner's name, and everything else (allowing Mystery Boxes, taking the fees, pausing, changing the rules) is done on [giwabets.fun/pvp](https://giwabets.fun/pvp) with the owner's wallet connected.
- **The engine** has a wallet of its own. Setup makes its key on this machine and keeps it in `engine/.env` (not in git). It can only open and settle rounds. If the file gets lost, run setup again and it makes a new one.

The engine needs a little ETH for gas, roughly 0.0002 a day. Setup sends it 0.01. When the log says `LOW BALANCE`, send some more to the address in the log.

## Changing the rules

```bash
node engine/setup.mjs --env-file /path/to/owner/.env --min-eth 0.01     # ETH a wallet has to hold to mint
node engine/setup.mjs --env-file /path/to/owner/.env --point-bets 50    # only the first 50 bets of a day earn GBP; 0 = all
```

The website reads both from the contracts, so nothing has to be built again.

## Is it running?

- `pm2 logs giwabets-engine` prints one line per round, and a line starting with `!` when something needs attention.
- `https://g-api.test-hub.xyz/engine` answers 200 while a round is open and 503 when none is, and shows the engine's balance. Point a free uptime monitor at it to get a message when rounds stop.

## Settings

| Variable | Default |
|---|---|
| `RPC_URL` | GIWA's public RPC, then its Flashblocks RPC; a comma-separated list is tried in order |
| `ENGINE_KEY` | instead of `engine/.env` |
| `DRAND_URLS` | drand's public servers; a comma-separated list replaces them |

## Later contracts

GBETS and GBP are separate from the games. An NFT or a staking contract can use them once the owner calls `setAllowed(address, true)` on the coin, and a new games contract could take over the same way without anybody losing a balance.

# GiwaBets leaderboard API

`index.mjs` reads every bet from the games contract in `shared/gbets.json`, puts wallets in order and serves the result as JSON. It uses viem from the site's `node_modules`; Node 20+.

- **All time:** most GBP first. GBP are read from their contract (`earned`), so points spent later on an NFT don't cost a wallet its rank. They come from bets on the 8 games and from PvP's Mystery Boxes. A tie goes to whoever got there first.
- **This week:** most bets on the 8 games since Sunday 00:00 IST.

## Endpoints

| Path | Returns |
|---|---|
| `GET /board` | top 100 of all time and of this week, and the totals: wallets that minted, GBETS minted, bets, players |
| `GET /board/:wallet` | one wallet's GBP, rank, and bets and rank this week |
| `GET /health` | how many bets there are and how many are indexed |
| `GET /engine` | 200 while a round is open for bets, 503 when none is, with the engine wallet's balance: for an uptime monitor |

## Settings (environment variables)

| Variable | Default |
|---|---|
| `PORT` / `HOST` | `3917` / `127.0.0.1` |
| `DATA_FILE` | `./points-state.json` |
| `EXCLUDE_WALLETS` | none (comma-separated wallets that shouldn't be listed) |
| `RPC_URL` | GIWA's public RPC, then its Flashblocks RPC |

It polls every 8 seconds. The data file only saves time after a restart: when it is missing, or belongs to other contracts, everything is read again, 150 bets per request.

## Run on the VPS

`node deploy/start-gbets.mjs` starts or restarts it. By hand:

```bash
mkdir -p /var/www/giwabets-points
cd /var/www/giwabets-frontend
PORT=3917 DATA_FILE=/var/www/giwabets-points/state.json pm2 start points/index.mjs --name giwabets-points
curl -s http://127.0.0.1:3917/health   # wait for "ok":true, then:
pm2 save
```

Port 3210 is already used by another app on the VPS, so the API uses 3917. `deploy/Caddyfile.giwabets-api` must point to the same port. After pulling new code: `pm2 restart giwabets-points`.

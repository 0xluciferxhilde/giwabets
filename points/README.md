# GiwaBets points API

`index.mjs` indexes `BetPlaced` logs from the 8 game contracts and serves Season 1 points and the weekly leaderboard as JSON. It has no dependencies; Node 22+ is enough.

## Rules it applies

- **Daily:** 3 bets in one IST day earn +100 points.
- **Weekly:** wallets are ranked by bets in the week, Sunday 00:00 IST to Sunday 00:00 IST. When a week ends, the top 100 earn 10,000 (#1), 8,000 (#2–5), 5,000 (#6–10), 2,000 (#11–50) or 1,000 (#51–100). A tie goes to whoever reached that count first.
- Points add up across weeks. Only bets of at least 0.01 ETH count, and the contracts' owner wallet is excluded.

## Endpoints

| Path | Returns |
|---|---|
| `GET /leaderboard` | this week's top 100 (with the points each rank would earn), last week's top 10, rules, time to reset |
| `GET /profile/:wallet` | total points (daily + weekly), today's bets toward the 3-bet bonus, this week's bets, rank and projected points |
| `GET /health` | indexing status |

## Settings (environment variables)

| Variable | Default |
|---|---|
| `PORT` / `HOST` | `3210` / `127.0.0.1` |
| `DATA_FILE` | `./points-state.json` |
| `SEASON_START` | `2026-11-29T00:00:00+05:30` |
| `MIN_STAKE_WEI` | `10000000000000000` (0.01 ETH) |
| `EXCLUDE_WALLETS` | the contracts' owner (comma-separated) |
| `RPC_URL` | `https://sepolia-rpc.giwa.io` |

Changing `SEASON_START` or `MIN_STAKE_WEI` rebuilds the index from scratch. While catching up it sends about 2 RPC requests per second, then one every 10 seconds. The RPC allows about 7 per second per IP, and the round engine uses the same IP.

## Run on the VPS

```bash
mkdir -p /var/www/giwabets-points
cd /var/www/giwabets-frontend
PORT=3210 DATA_FILE=/var/www/giwabets-points/state.json pm2 start points/index.mjs --name giwabets-points
pm2 save
curl -s http://127.0.0.1:3210/health
```

After pulling new code, restart only this process: `pm2 restart giwabets-points`.

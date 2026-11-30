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
| `GET /stats` | all-time bet count (every wallet, any stake, since the contracts were deployed) |
| `GET /health` | indexing status |

## Settings (environment variables)

| Variable | Default |
|---|---|
| `PORT` / `HOST` | `3917` / `127.0.0.1` |
| `DATA_FILE` | `./points-state.json` |
| `SEASON_START` | `2026-11-29T00:00:00+05:30` |
| `MIN_STAKE_WEI` | `10000000000000000` (0.01 ETH) |
| `EXCLUDE_WALLETS` | the contracts' owner (comma-separated) |
| `RPC_URL` | `https://sepolia-rpc.giwa.io` |

The first start reads every block since the contracts were deployed (about 1,000 requests at 2 per second, roughly 10 minutes) to count all-time bets; `/health` shows `behind` until it catches up. Changing `SEASON_START` or `MIN_STAKE_WEI` rebuilds the index from scratch. While catching up it sends about 2 RPC requests per second, then one every 10 seconds. The RPC allows about 7 per second per IP, and the round engine uses the same IP.

## Run on the VPS

```bash
mkdir -p /var/www/giwabets-points
cd /var/www/giwabets-frontend
PORT=3917 DATA_FILE=/var/www/giwabets-points/state.json pm2 start points/index.mjs --name giwabets-points
sleep 30
curl -s http://127.0.0.1:3917/health   # wait for "ok":true, then:
pm2 save
```

Port 3210 is already used by another app on the VPS, so the API uses 3917. Check a port is free before changing it: `ss -ltn` lists what is listening, and `/etc/caddy` shows the ports the other sites proxy to. `deploy/Caddyfile.giwabets-api` must point to the same port.

After pulling new code, restart only this process: `pm2 restart giwabets-points`.

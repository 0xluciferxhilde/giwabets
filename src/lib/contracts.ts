/** contracts.ts — the GiwaBets contracts on GIWA Sepolia (chainId 91342).
 *
 *  GBETS: the coin of the 8 games. Each wallet mints 10,000 for free, once.
 *  GBP:   GiwaBets Points, 10 for every bet, and more in PvP's Mystery Boxes. They decide the leaderboard.
 *  Games: rounds, bets and payouts of all 8 games.
 *  PvP:   30 tiles, one number from drand, bets in test ETH.
 *  engine/setup.mjs writes their addresses to shared/gbets.json; the source is in contracts/.
 */
import { parseAbi } from "viem";
import live from "../../shared/gbets.json";
import { HEX, type ModeId } from "./modes";

type Address = `0x${string}`;
export const GBETS = live.gbets as Address;
export const GBP = live.gbp as Address;
export const GAMES = live.games as Address;
export const PVP = (live as { pvp?: string }).pvp as Address;
/** false only before the contracts are deployed; deploy/deploy-vps.sh never publishes such a build */
export const READY = [GBETS, GBP, GAMES].every((a) => /^0x[0-9a-fA-F]{40}$/.test(a));
/** PvP came later than the others, so it has its own */
export const PVP_READY = /^0x[0-9a-fA-F]{40}$/.test(PVP ?? "");

export const FREE_MINT = 10_000;

export const COIN_ABI = parseAbi([
  "function balanceOf(address account) view returns (uint256)",
  "function totalSupply() view returns (uint256)",
  // GBETS
  "function mint()",
  "function mintedAt(address wallet) view returns (uint256)",
  "function minters() view returns (uint256)",
  "function minEth() view returns (uint256)",
  "function latestMints(uint256 count) view returns (address[] who, uint256[] times)",
  // GBP
  "function earned(address wallet) view returns (uint256)",
  // both, for the owner
  "function owner() view returns (address)",
  "function allowed(address who) view returns (bool)",
  "function setAllowed(address who, bool yes)",
]);

export const GAMES_ABI = parseAbi([
  "struct RoundView { uint256 id; uint256 lockAt; uint256 settleAt; uint256 target; uint8 state; uint256 txLine; uint256 gasLine; bytes32 hash; uint256 txCount; uint256 gasUsed; uint256[8] results; uint256[8] bets; uint256[4] firstSide; }",
  "struct BetView { uint256 number; address player; uint256 round; uint256 game; uint256 pick; uint256 placedAt; uint256 settleAt; uint256 target; uint256 line; uint8 state; uint256 result; uint256 payout; }",
  "function bet(uint256 round, uint256 game, uint256 pick)",
  "function latestRounds(uint256 count) view returns (RoundView[] list)",
  "function latestBets(uint256 skip, uint256 count) view returns (BetView[] list)",
  "function betsOfPlayer(address player, uint256 skip, uint256 count) view returns (BetView[] list)",
  "function betsOfRound(uint256 round, uint256 skip, uint256 count) view returns (BetView[] list)",
  "function betCount() view returns (uint256)",
  "function playerCount() view returns (uint256)",
  "function pointBetsPerDay() view returns (uint256)",
  "function players(address player) view returns (uint32 bets, uint32 wins, uint32 day, uint32 today, uint128 won)",
  "event BetPlaced(uint256 indexed round, address indexed player, uint256 game, uint256 pick)",
]);

export const PVP_ABI = parseAbi([
  "struct Info { uint256 open; uint256 time; uint256 roundSeconds; uint256 minBet; uint256 bonanzaPot; uint256 fees; uint256 keepPercent; bool matched; bool paused; }",
  "struct RoundView { uint256 id; uint256 startedAt; uint256 closeAt; uint256 drandRound; uint8 state; uint256 tile; bool bonanza; bool matched; uint256 players; uint256 bets; uint256 unpaid; uint256 prize; uint256 extra; bytes32 random; uint256[30] onTile; }",
  "struct BetView { address player; uint256 each; uint256 tiles; uint256 back; }",
  "function bet(uint256 round, uint256 tiles) payable",
  "function takeBack(uint256 round)",
  "function draw(uint256 round, bytes signature)",
  "function pay(uint256 round, uint256 max)",
  "function giveBack(uint256 round)",
  "function claim(address to)",
  "function openBox() returns (uint256 rarity, uint256 points)",
  "function info() view returns (Info)",
  "function roundsFrom(uint256 from, uint256 count) view returns (RoundView[] list)",
  "function getRound(uint256 id) view returns (RoundView v)",
  "function betsOf(uint256 round, uint256 skip, uint256 count) view returns (BetView[] list)",
  "function playerIn(uint256 round, address player) view returns (uint256[30] staked, uint256 back)",
  "function roundsOfPlayer(address player, uint256 skip, uint256 count) view returns (uint256[] list)",
  "function boxesOf(address player) view returns (uint256 played, uint256 opened, uint256 ready, uint256 today)",
  "function owed(address player) view returns (uint256)",
  "function owner() view returns (address)",
  "function setPaused(bool on)",
  "function setRules(uint256 roundSeconds, uint256 minBet, uint256 keepPercent, bool matched)",
  "function takeFees(address to)",
  "function fillPot() payable",
  "event BoxOpened(address indexed player, uint256 number, uint256 rarity, uint256 points)",
]);

/* ------------------------------------------------------------------ games */

/** The games in the order the contract numbers them. */
export const ORDER: ModeId[] = ["coinflip", "hilo", "txou", "gasou", "digit", "number", "closest", "perfectblock"];
export const gameId = (mode: ModeId) => ORDER.indexOf(mode);

/** Two-sided games: the contract calls these 1 and 2. */
export const SIDES: Partial<Record<ModeId, [string, string]>> = {
  coinflip: ["even", "odd"], hilo: ["low", "high"], txou: ["over", "under"], gasou: ["over", "under"],
};

/** A pick as the page writes it, as the number the contract takes. */
export function encodePick(mode: ModeId, pick: string): bigint {
  const sides = SIDES[mode];
  if (sides) return BigInt(sides.indexOf(pick) + 1);
  return mode === "digit" ? BigInt(parseInt(pick, 16)) : BigInt(pick);
}

/** The other way round: 1 -> "even", 10 -> "a", 44595762 -> "44595762". */
export function decodePick(mode: ModeId, v: bigint): string {
  const sides = SIDES[mode];
  if (sides) return sides[Number(v) - 1] ?? "";
  return mode === "digit" ? HEX[Number(v)] : v.toString();
}

/** State of a round, as the contract numbers it. */
export const STATES = ["open", "settled", "refunded"] as const;
export type RoundState = (typeof STATES)[number];

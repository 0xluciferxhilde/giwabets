import React from "react";
import { FREE_MINT, GAMES, GBETS, GBP, PVP, PVP_READY } from "../lib/contracts";
import { HASH, MARKETS } from "../lib/markets";
import { GBP_PER_BET, PAYS, fmt } from "../lib/payout";
import { useTotals } from "../lib/coins";
import { EXPLORER_URL } from "../lib/config";
import { Link } from "../lib/router";
import GameArt from "../components/GameArt";
import RoundRail from "../components/RoundRail";
import DocFrame from "../components/DocFrame";

const TOC: Array<[string, string]> = [["start", "Before you start"], ["round", "A round"], ["games", "The games"], ["pay", "What you win"], ["points", "Points"], ["pvp", "PvP"], ["fairness", "What is enforced"], ["contracts", "Contracts"]];
/** The contracts of the time when bets were made in test ETH. */
const BEFORE: Array<[string, string]> = [["Coin Flip", "0x17b1B887da0985335AA3112a9a93CB34844BA562"], ["Hi-Lo", "0x7DBeB4311B620a27af9925232be1CC877E5dA7D3"], ["Lucky Digit", "0x1BfFF6a04E53392Cf4A03FeE3c05e312AE8F0f8B"], ["Number 0-99", "0xD2abE17989bD5e2F54c95959D15DeCd6409F2b09"], ["Closest", "0x04764Cca2A234046Dbe68761aa268DD4c2F189dC"], ["Perfect Block", "0x68a94e5c4Eb96A560B78e4E83b1aECfF5293319F"], ["Txn Over/Under", "0x9131DFc812321E7C93BA985Dad49FbBBd9cfc564"], ["Gas Over/Under", "0x429Fa7120f24e4dDBd29a187a96cC27eC207281e"]];

export default function DocsPage() {
  const totals = useTotals();
  const link = (address: string, text: string = address) => <a className="g-text-link" href={`${EXPLORER_URL}/address/${address}?tab=contract`} target="_blank" rel="noreferrer">{text}</a>;
  return (
    <DocFrame path="/docs" toc={TOC}>
      <h1>How GiwaBets works</h1>
      <p className="g-lead">You guess a number that doesn't exist yet. It comes from a block of the GIWA blockchain that hasn't been made, so nobody can know it, and we can't choose it. It's free to play.</p>

      <h2 id="start">Before you start</h2>
      <p>You play with coins. Every wallet gets {fmt(FREE_MINT)} of them for free, once. <Link className="g-text-link" to="/mint">Get your coins</Link>. They have no other use and no price. On the chain they are a token called GBETS.</p>
      <p>To get them, a wallet has to hold {totals?.minEth ?? 0.01} test ETH on GIWA Sepolia. The test ETH stays in the wallet. Apart from that it's only needed for the network's fees, far below 0.0001 each, and for <Link className="g-text-link" to="/about">PvP</Link>. <Link className="g-text-link" to="/mint#eth">Where to get test ETH</Link></p>
      <p>Without a wallet you can try every game for free, as often as you like.</p>

      <h2 id="round">A round, start to finish</h2>
      <RoundRail />
      <p>One block decides all 8 games of a round: the one made in the round's last second. The contract fixes that block when the round opens, before anyone guesses. Results are usually there one to three seconds after it. <Link className="g-text-link" to="/rounds">All open rounds</Link></p>

      <h2 id="games">The games</h2>
      <p>{HASH} Six of the games read it, two look at how much is going on.</p>
      <ul className="g-doc-games">{MARKETS.map((m) => <li key={m.id}><GameArt art={m.id} /><div><h3><Link className="g-text-link" to={`/market/${m.slug}`}>{m.label}</Link></h3><p>{m.rule}</p></div></li>)}</ul>
      <h3>How the limits are set</h3>
      <p>Traffic on GIWA changes a lot during a day, so Busy or quiet and Heavy or light have a new limit in every round. When a round opens, our server looks at the last 10 minutes of blocks and takes the value that half of them were above. That makes both sides about equally likely. The limit is stored in the contract and never changes after that.</p>

      <h2 id="pay">What you win</h2>
      <p>A guess always costs 1 coin. A right one brings as many coins as there are equally likely answers, so over time no side has an edge. There is no fee. The contract pays, so you can play alone: it doesn't matter what others say, or whether there are any.</p>
      <table className="g-table g-pays">
        <thead><tr><th>Game</th><th>Chance</th><th className="r">You win</th></tr></thead>
        <tbody>{MARKETS.map((m) => <tr key={m.id}><td>{m.label}</td><td>{m.chart === "line" ? "about 1 in 2" : `1 in ${PAYS[m.id]}`}</td><td className="r g-n">{PAYS[m.id]} coins</td></tr>)}</tbody>
      </table>
      <p>The coins go out in the same transaction that decides the round. You can guess once per round in each game.</p>

      <h2 id="points">Points</h2>
      <p>Every guess earns {GBP_PER_BET} points, right or wrong. PvP gives them too, in <Link className="g-text-link" to="/about#box">Mystery Boxes</Link>. All points a wallet ever earned decide its <Link className="g-text-link" to="/leaderboard">rank</Link>. On the chain they are a token called GBP, for GiwaBets Points, and have nothing to do with pounds sterling.{totals && totals.pointBetsPerDay > 0 ? ` Only the first ${totals.pointBetsPerDay} guesses of a day count. A new day starts at 00:00 UTC.` : ""}</p>
      <p>The plan is a GiwaBets NFT that wallets at the top can get with their points, and that earns coins when it is staked. The design and the date aren't set yet. Points that are spent on it won't cost a wallet its rank.</p>
      <p>Coins and points can't be bought, sold or sent to another wallet, and they can't be exchanged for ETH or money.</p>

      <h2 id="pvp">PvP</h2>
      <p>In <Link className="g-text-link" to="/pvp">PvP</Link> you play against other people, and with test ETH instead of coins: 30 tiles, one number from drand, and the players on that tile win from all the others. It has a contract and rules of its own. <Link className="g-text-link" to="/about">How PvP works</Link></p>

      <h2 id="fairness">What is enforced, and what you trust us with</h2>
      <p>This is about the 8 games. <Link className="g-text-link" to="/about#trust">The same for PvP</Link></p>
      <h3>Enforced by the contracts</h3>
      <ul className="dots">
        <li>The free coins once per wallet, 1 coin per guess, {GBP_PER_BET} points per guess, and what a right one brings.</li>
        <li>No guesses after a round closes. The contract checks the time itself.</li>
        <li>The deciding block is fixed when the round opens. The contract compares its hash with the chain before it accepts a result, and works out six of the eight games from that hash itself.</li>
        <li>The limits of Busy or quiet and Heavy or light can't change once a round is open.</li>
        <li>If a round isn't decided within about two hours, anyone can have every coin in it sent back.</li>
      </ul>
      <h3>Done by our server</h3>
      <ul className="dots">
        <li>It opens rounds and sets their limits.</li>
        <li>For Busy or quiet and Heavy or light it sends the block's transaction count and gas used, because contracts can't read them. You can compare both with the explorer.</li>
      </ul>
      <h3>What we could change</h3>
      <ul className="dots">
        <li>The wallet that owns the contracts can change how much test ETH the free coins need, limit how many guesses a day earn points, name another engine, and let new contracts, such as the NFT, give out and take coins and points. It can't change a round, a guess or what a right one brings.</li>
      </ul>
      <p>Open any past round in a game's details, and your browser works its results out itself.</p>

      <h2 id="contracts">Contracts</h2>
      <p>All of them are on GIWA Sepolia, chain ID 91342.</p>
      <table className="g-table g-contracts">
        <tbody>{[["Coins (GBETS)", GBETS], ["Points (GBP)", GBP], ["The 8 games", GAMES], ...(PVP_READY ? [["PvP", PVP]] : [])].map(([name, a]) => <tr key={name}><td>{name}</td><td>{link(a)}</td></tr>)}</tbody>
      </table>
      <p>Until December 2026, bets were made in test ETH on eight other contracts: {BEFORE.map(([name, a], i) => <React.Fragment key={a}>{i > 0 && (i === BEFORE.length - 1 ? " and " : ", ")}{link(a, name)}</React.Fragment>)}. They take no new rounds.</p>
    </DocFrame>
  );
}

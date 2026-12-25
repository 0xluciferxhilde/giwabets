import React from "react";
import type { Abi } from "viem";
import { ExternalLink } from "lucide-react";
import { RETURN_AFTER_MS, TILES, eth, loadOlderRounds, playersOf, refreshPvp, refreshPvpMine, tilesOf, tilesText, toGwei, type MyRound, type PvpPlayer, type PvpRound, type PvpState } from "../../lib/pvp";
import { expectRound } from "../../lib/pvpWatch";
import { useWrite } from "../../lib/useWrite";
import { PVP, PVP_ABI } from "../../lib/contracts";
import { readMany } from "../../lib/read";
import { EXPLORER_URL } from "../../lib/config";
import { count, num, shortAddr } from "../../lib/markets";
import { useAt, whenOf } from "../../lib/clock";
import { drandTime, drandUrl, getDrand, tileOf } from "../../../shared/drand.js";
import { TILE } from "../GameIcon";
import { Empty, Skel } from "../bits";
import Dialog from "../../ui/Dialog";
import Tick from "../../ui/Tick";
import { toast } from "../../ui/Toasts";

/** The number a round came to, on a roof tile. Jade when somebody was on it. */
export function NumberTile({ round, size = 46 }: { round: PvpRound; size?: number }) {
  const won = round.state === "drawn" && round.onTile[round.tile - 1] > 0;
  return (
    <span className={`g-pvp-num${won ? " won" : ""}`} style={{ width: size, height: (size * 64) / 88, fontSize: size * 0.36 }}>
      <svg viewBox="0 1 88 64" aria-hidden="true"><path d={TILE} /></svg>
      <b className="g-n">{round.state === "drawn" ? round.tile : "–"}</b>
    </span>
  );
}

/** Everybody in a round, the biggest bet first. */
export function Players({ list, round, addr }: { list: PvpPlayer[]; round: PvpRound; addr: string | null }) {
  return (
    <table className="g-table g-pvp-players">
      <thead><tr><th>Player</th><th>Tiles</th><th className="r">Put in</th>{round.over && <th className="r">Got back</th>}</tr></thead>
      <tbody>
        {[...list].sort((a, b) => b.total - a.total).map((p) => (
          <tr key={p.player} className={p.player === addr ? "me" : ""}>
            <td><a className="g-n" href={`${EXPLORER_URL}/address/${p.player}`} target="_blank" rel="noreferrer">{p.player === addr ? "You" : shortAddr(p.player)}</a></td>
            <td>{tilesText(p.tiles)}</td>
            <td className="r g-n">{eth(p.total)} ETH</td>
            {round.over && <td className={`r g-n${p.back > p.total ? " g-win-t" : ""}`}>{eth(p.back)} ETH</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const ended = (r: PvpRound) => r.over && r.state !== "takenBack";
/** What a round came to, in a few words. */
export function endOf(r: PvpRound): string {
  if (r.state === "returned") return "Not drawn in time, everything went back";
  return r.onTile[r.tile - 1] ? `Tile won ${eth(r.prize)} ETH${r.bonanza ? " with the Bonanza" : ""}` : "Nobody on it, everything went back";
}

export function Past({ state, onOpen }: { state: PvpState; onOpen: (r: PvpRound) => void }) {
  const [busy, setBusy] = React.useState(false);
  const list = state.rounds.filter(ended);
  if (!state.loaded) return <Skel w="100%" h={120} />;
  if (!list.length) return <Empty title="No round has been drawn yet">The first one starts as soon as two players are in.</Empty>;
  return (
    <>
      <table className="g-results g-pvp-past">
        <thead><tr><th>Round</th><th>Number</th><th>Players</th><th className="r">In the pot</th><th>How it ended</th></tr></thead>
        <tbody>
          {list.map((r) => (
            <tr key={r.id} onClick={() => onOpen(r)}>
              <th><button aria-haspopup="dialog">{r.id}<span>{whenOf(r.closeAt)}</span></button></th>
              <td><NumberTile round={r} /></td>
              <td className="g-n">{r.players}</td>
              <td className="r g-n">{eth(r.pot)} ETH</td>
              <td className="how">{endOf(r)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!state.complete && <button className="g-btn soft g-after" disabled={busy} onClick={async () => { setBusy(true); await loadOlderRounds(); setBusy(false); }}>{busy ? "Reading" : "Show older rounds"}</button>}
    </>
  );
}

export function Mine({ rounds, loaded, addr, onOpen, connect }: { rounds: MyRound[]; loaded: boolean; addr: string | null; onOpen: (r: PvpRound) => void; connect: () => void }) {
  if (!addr) return <Empty title="Your rounds show up here" action={<button className="g-btn soft sm" onClick={connect}>Connect wallet</button>}>Connect the wallet you play with.</Empty>;
  if (!loaded) return <Skel w="100%" h={120} />;
  if (!rounds.length) return <Empty title="You haven't played PvP yet">Pick tiles in the ring and place your first bet.</Empty>;
  return (
    <table className="g-results g-pvp-past mine">
      <thead><tr><th>Round</th><th>Number</th><th>Your tiles</th><th className="r">Put in</th><th className="r">Got back</th></tr></thead>
      <tbody>{rounds.map((x) => <MyRow key={x.round.id} one={x} addr={addr} onOpen={onOpen} />)}</tbody>
    </table>
  );
}

/** The engine finishes every round within seconds. Should it ever be asleep, whoever is in the round can do it here:
 *  hand in drand's number, pay the rest, or after two hours send all bets back. */
function MyRow({ one: { round: r, staked, total, back }, addr, onOpen }: { one: MyRound; addr: string; onOpen: (r: PvpRound) => void }) {
  const { pvpDo, phase } = useWrite();
  const [busy, setBusy] = React.useState(false);
  const todo = useAt((now) => (!r.closeAt || (r.over && !r.unpaid) ? null
    : r.over ? (now > r.closeAt + 60_000 ? "pay" : null)
    : now > r.closeAt + RETURN_AFTER_MS + 2000 ? "giveBack"
    : now > drandTime(r.drand) * 1000 + 25_000 ? "draw" : null));
  const finish = async (e: React.MouseEvent) => {
    e.stopPropagation(); // the row itself opens the round
    if (!todo) return;
    setBusy(true);
    const number = todo === "draw" ? await getDrand(r.drand) : null;
    const done = todo === "draw" && !number ? { ok: false as const, message: "drand doesn't answer right now. Try again in a moment." }
      : await pvpDo(todo, BigInt(r.id), ...(number ? [number.signature] : todo === "pay" ? [100n] : []));
    setBusy(false);
    refreshPvp(); refreshPvpMine();
    if (done.ok === true) expectRound(addr, r.id); // says how it ended
    else toast({ tone: "warn", title: "Nothing changed", body: done.message, ms: 10_000 });
  };
  return (
    <tr onClick={() => onOpen(r)}>
      <th><button aria-haspopup="dialog">{r.id}<span>{r.closeAt ? whenOf(r.closeAt) : "waiting"}</span></button></th>
      <td>{r.over ? <NumberTile round={r} /> : <span className="g-muted">{r.closeAt && todo !== "giveBack" ? "soon" : "–"}</span>}</td>
      <td>{tilesText(staked.flatMap((x, i) => (x ? [i + 1] : [])))}</td>
      <td className="r g-n">{eth(total)} ETH</td>
      <td className={`r g-n${r.over && back > total ? " g-win-t" : ""}`}>
        {!todo ? (r.over ? `${eth(back)} ETH` : "–")
          : <button className="g-btn soft sm" disabled={busy || phase !== "idle"} onClick={finish}>{phase === "wallet" ? "Check your wallet" : busy ? "One moment" : todo === "giveBack" ? "Get it back" : "Pay it out"}</button>}
      </td>
    </tr>
  );
}

/** One finished round: who got what, and how its number can be worked out by anybody. */
export function RoundDialog({ round: r, addr, onClose }: { round: PvpRound; addr: string | null; onClose: () => void }) {
  const [list, setList] = React.useState<PvpPlayer[] | null>(null);
  const [beacon, setBeacon] = React.useState<{ randomness: string } | null | undefined>(undefined);
  React.useEffect(() => {
    let alive = true;
    void readMany([{ to: PVP, abi: PVP_ABI as Abi, fn: "betsOf", args: [BigInt(r.id), 0n, 500n] }]).then(([bets]) => {
      if (alive && bets) setList(playersOf(r, (bets as any[]).map((b) => ({ player: String(b.player).toLowerCase(), each: toGwei(b.each), tiles: tilesOf(Number(b.tiles)) }))));
    }).catch(() => {});
    if (r.state === "drawn") void getDrand(r.drand).then((x) => { if (alive) setBeacon(x); });
    return () => { alive = false; };
  }, [r]);
  const n = BigInt(r.random), rest = Number(n % BigInt(TILES)), same = beacon != null && beacon.randomness === r.random && tileOf(beacon.randomness) === r.tile;
  return (
    <Dialog title={`PvP round ${r.id}`} size="lg" onClose={onClose}>
      <div className="g-pvp-one">
        <NumberTile round={r} size={104} />
        <div>
          <p className="big">{r.state === "drawn" ? (r.onTile[r.tile - 1] ? `Tile ${r.tile} won ${eth(r.prize)} ETH` : `Nobody was on tile ${r.tile}`) : "This round wasn't drawn"}</p>
          <p className="g-muted">{count(r.players, "player")}, {eth(r.pot)} ETH in the pot, closed {whenOf(r.closeAt)}. {r.state === "returned" ? "drand's number wasn't handed in within two hours, so everything went back." : r.onTile[r.tile - 1] ? (r.bonanza ? `A Bonanza round: ${eth(r.extra)} ETH came from the pot.` : "") : "Everybody got everything back."}</p>
        </div>
      </div>
      {!list ? <Skel w="100%" h={90} /> : <div className="g-scroll-x"><Players list={list} round={r} addr={addr} /></div>}
      {r.state === "drawn" && (
        <section className="g-pvp-check">
          <h3>Check the number yourself</h3>
          <ol>
            <li>When the second player joined, the contract fixed which drand number would decide: <b className="g-n">round {num(r.drand)}</b>. It didn't exist yet.</li>
            <li>drand published it at {new Date(drandTime(r.drand) * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" })}, {drandTime(r.drand) - r.closeAt / 1000} seconds after the last bet:<code>{r.random}</code></li>
            <li>Divided by 30 it leaves {rest}. Plus 1, that is <b>tile {rest + 1}</b>.</li>
          </ol>
          <div className="foot">
            {beacon === undefined ? <p className="g-muted">Asking drand for its number…</p>
              : same ? <p className="ok"><Tick size={30} />Your browser has just asked drand, and it's the same number.</p>
              : beacon === null ? <p className="g-muted">drand didn't answer your browser just now. You can open the number yourself.</p>
              : <p className="g-note warn">drand gives another number than the contract has. That should be impossible: please tell us.</p>}
            <a className="g-btn soft sm" href={drandUrl(r.drand)} target="_blank" rel="noreferrer">Open it at drand<ExternalLink size={14} /></a>
          </div>
        </section>
      )}
    </Dialog>
  );
}

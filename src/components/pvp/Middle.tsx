import React from "react";
import { AnimatePresence } from "framer-motion";
import * as m from "framer-motion/m";
import { eth, playersOf, refreshPvp, type PvpRound, type PvpState } from "../../lib/pvp";
import { chainNow, clock, useNow } from "../../lib/clock";
import { count, num } from "../../lib/markets";
import { outcome } from "../../lib/pvpWatch";
import { useSession } from "../../lib/session";
import { useWrite } from "../../lib/useWrite";
import { drandTime } from "../../../shared/drand.js";
import { TILE } from "../GameIcon";
import { Skel } from "../bits";
import Roll from "../../ui/Roll";
import type { Drawn } from "./useDraw";

/** What the middle of the ring says: who is in, how long it still takes, what came out. */
export default function Middle({ state, round, draw, onNext }: { state: PvpState; round: PvpRound | null; draw: Drawn | null; onNext: () => void }) {
  const { addr } = useSession();
  const key = !state.loaded ? "load" : draw ? (draw.landed ? `r${draw.id}` : `d${draw.id}`) : round?.closeAt ? "run" : `wait${round?.players ?? 0}`;
  return (
    <AnimatePresence mode="wait" initial={false}>
      <m.div key={key} className="g-pvp-mid" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
        {!state.loaded ? <Skel w="52%" h={34} />
          : draw ? (draw.landed ? <Result draw={draw} state={state} addr={addr} onNext={onNext} /> : <Drawing draw={draw} onNext={onNext} />)
          : round?.closeAt ? <Running round={round} />
          : <Waiting state={state} round={round} addr={addr} />}
      </m.div>
    </AnimatePresence>
  );
}

/** Two places, one tile for each player who is in. */
function Seats({ n, mine }: { n: number; mine: boolean }) {
  return (
    <svg className="seats" viewBox="0 0 196 66" aria-hidden="true">
      <path d={TILE} className={n > 0 ? (mine ? "cool" : "warm") : ""} />
      <path d={TILE} transform="translate(106 0)" className={n > 1 ? "warm" : n > 0 ? "next" : ""} />
    </svg>
  );
}

function Waiting({ state, round, addr }: { state: PvpState; round: PvpRound | null; addr: string | null }) {
  const one = round?.players === 1 ? playersOf(round, state.bets[round.id])[0] : null, mine = !!one && one.player === addr;
  if (!round || round.players === 0) return <><Seats n={0} mine={false} /><b className="h">Nobody is in yet</b><p>The clock starts when two players are in.</p></>;
  return <><Seats n={1} mine={mine} /><b className="h">1 of 2 players</b><p>{mine ? "You're in. The clock starts when somebody joins." : <><b className="g-n">{eth(round.pot)} ETH</b> waits for an opponent. Join and the clock starts.</>}</p></>;
}

function Running({ round }: { round: PvpRound }) {
  const left = round.closeAt - useNow();
  return (
    <>
      <span className="g-sr" aria-live="polite">{left > 0 ? "Bets are open" : "Bets are closed"}</span>
      <b className={`clock g-n${left <= 10_000 ? " soon" : ""}`}>{left > 0 ? clock(left) : "Closed"}</b>
      <p><b className="g-n"><Roll value={eth(round.pot)} /> ETH</b> from {count(round.players, "player")}</p>
    </>
  );
}

function Drawing({ draw, onNext }: { draw: Drawn; onNext: () => void }) {
  const now = useNow(), left = Math.ceil((drandTime(draw.round.drand) * 1000 - now) / 1000), late = now - drandTime(draw.round.drand) * 1000 > 20_000;
  return (
    <>
      <b className="h">Bets are closed</b>
      <p>{draw.tile != null ? "The number is in" : left > 0 ? <>drand's number comes in <b className="g-n">{left} s</b></> : late ? "drand doesn't answer yet. The round is drawn as soon as it does." : "Asking drand for the number"}</p>
      {late ? <button className="g-btn soft sm" onClick={onNext}>Next round</button> : <p className="small g-n">drand round {num(draw.round.drand)}</p>}
    </>
  );
}

function Result({ draw, state, addr, onNext }: { draw: Drawn; state: PvpState; addr: string | null; onNext: () => void }) {
  const { round } = draw, tile = draw.tile!, on = round.onTile[tile - 1];
  const all = React.useMemo(() => playersOf(round, state.bets[round.id]), [round, state.bets]);
  const me = all.find((p) => p.player === addr), winners = all.filter((p) => p.staked[tile - 1] > 0).length;
  const mine = me && round.over ? outcome({ round, staked: me.staked, total: me.total, back: me.back }) : null;
  return (
    <>
      <b className={`number g-n${on && (!me || me.staked[tile - 1] > 0) ? " won" : ""}`}>{tile}</b>
      {round.bonanza && <span className="tag">Bonanza <b className="g-n">+{eth(round.extra)} ETH</b></span>}
      <div role="status">
        {mine ? <b className={`h ${mine.tone}`}>{mine.title}</b>
          : <b className="h">{on ? (round.over ? `${winners === 1 ? "One player" : `${winners} players`} won ${eth(round.prize)} ETH` : `Tile ${tile} wins`) : "Nobody was on it"}</b>}
        <p>{mine ? mine.body.replace(/^Tile \d+ was drawn[^.]*\. ?/, (x) => (x.includes("nobody") ? "Nobody was on this tile." : ""))
          : on ? (round.over ? "" : "The payout is on its way.") : "Everybody gets everything back."}</p>
      </div>
      {round.over ? <button className="g-btn soft sm" onClick={onNext}>Next round</button> : <PayOut draw={draw} onNext={onNext} />}
    </>
  );
}

/** The engine draws every round within seconds. Should it ever be asleep, anybody who is here can do it instead. */
function PayOut({ draw, onNext }: { draw: Drawn; onNext: () => void }) {
  const { addr } = useSession();
  const { pvpDo, phase } = useWrite();
  const [msg, setMsg] = React.useState("");
  const late = useNow() - drandTime(draw.round.drand) * 1000 > 25_000;
  if (!late) return <span className="hold" />;
  if (!addr || !draw.signature || chainNow() < draw.round.closeAt) return <button className="g-btn soft sm" onClick={onNext}>Next round</button>;
  const run = async () => { const r = await pvpDo("draw", BigInt(draw.id), draw.signature); refreshPvp(); if (r.ok === false) setMsg(r.message); };
  return <><button className="g-btn sm" disabled={phase !== "idle"} onClick={run}>{phase === "idle" ? "Pay everybody out" : "Check your wallet"}</button>{msg && <p className="small">{msg}</p>}</>;
}

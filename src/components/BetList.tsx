import React from "react";
import { AnimatePresence } from "framer-motion";
import * as m from "framer-motion/m";
import { blockOf, useTxs, type Bet } from "../lib/bets";
import { useSession } from "../lib/session";
import { MARKET, shortAddr, showPick } from "../lib/markets";
import { fmt } from "../lib/payout";
import { EXPLORER_URL } from "../lib/config";
import { clock, useNow, whenOf } from "../lib/clock";
import { Skel } from "./bits";

/** Guesses of any player with what became of them. New ones slide in at the top. */
export default function BetList({ bets, limit, game = true, wide = false, empty, error = false }: {
  /** null while they are being read */
  bets: Bet[] | null; limit: number;
  /** name the game in every line; not needed where all are about the same one */
  game?: boolean;
  /** one line per bet, for full-width pages */
  wide?: boolean; empty?: React.ReactNode; error?: boolean;
}) {
  const { addr } = useSession();
  const rows = React.useMemo(() => (bets ?? []).slice(0, limit), [bets, limit]);
  const txOf = useTxs(rows);
  if (!bets) return error ? <p className="g-muted">The guesses can't be read from the GIWA network right now. Trying again.</p>
    : <div className="g-feed" aria-hidden="true">{[0, 1, 2].map((i) => <div key={i} className="g-results-skel"><Skel w={110} /><Skel w={60} /></div>)}</div>;
  if (rows.length === 0) return <>{empty ?? <p className="g-muted">No guesses yet. Yours would be the first.</p>}</>;
  return (
    <ul className={`g-feed${wide ? " wide" : ""}`}>
      <AnimatePresence initial={false} mode="popLayout">
        {rows.map((b) => {
          const tx = txOf(b);
          return (
            <m.li key={b.number} layout="position" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.24 }}>
              <a href={tx ? `${EXPLORER_URL}/tx/${tx}` : `${EXPLORER_URL}/block/${blockOf(b)}`} target="_blank" rel="noreferrer">
                <span className="who g-n">{b.player === addr ? "You" : shortAddr(b.player)}</span>
                <span className="what">said <b className="g-n">{showPick(b.mode, b.pick, b.target).toLowerCase()}</b>{game && <> in {MARKET[b.mode].label}</>}</span>
                <span className={`eth g-n${b.win ? " g-win-t" : ""}`}>{b.win ? `won ${fmt(b.payout)}` : b.state === "settled" ? <span className="g-muted">not this time</span> : b.state === "refunded" ? "returned" : <Left to={b.settleAt} />}</span>
                <span className="when">{whenOf(b.placedAt)}</span>
              </a>
            </m.li>
          );
        })}
      </AnimatePresence>
    </ul>
  );
}

function Left({ to }: { to: number }) {
  const left = to - useNow();
  return <span className="g-muted">{left > 0 ? `in ${clock(left)}` : "any moment"}</span>;
}

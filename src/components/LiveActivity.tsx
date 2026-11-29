import React from "react";
import { Activity } from "lucide-react";
import { useRecentBets } from "../lib/chain";
import { MODE_MAP } from "../lib/modes";
import Coin from "./Coin";

function shortAddr(a: string) {
  return `${a.slice(0, 6)}…${a.slice(-4)}`;
}

/** Live feed of recent on-chain bets — makes rounds feel busy even before you bet. */
export default function LiveActivity({ active }: { active: boolean }) {
  const bets = useRecentBets(active);

  return (
    <div className="side" style={{ marginBottom: 16 }}>
      <div className="side-head">
        <Activity size={15} /> Live Activity
        <span className="la-dot" />
      </div>
      {bets.length === 0 ? (
        <div className="empty sm">Waiting for the next bet…</div>
      ) : (
        <div className="la-list">
          {bets.slice(0, 9).map((b) => {
            const label = MODE_MAP[b.mode]?.label || b.mode;
            return (
              <div className="la-row" key={b.key}>
                <span className="la-wallet mono">{shortAddr(b.wallet)}</span>
                <span className="la-mid">
                  bet <b className="la-pick">{b.pick.toUpperCase()}</b> on {label}
                </span>
                <span className="la-stake"><Coin size={12} /> {b.stake.toFixed(2)}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

import { PVP_READY } from "../../lib/contracts";
import { eth, roundOf, usePvp } from "../../lib/pvp";
import { useAt } from "../../lib/clock";
import { count } from "../../lib/markets";
import { useSession } from "../../lib/session";
import { Link } from "../../lib/router";
import { TILE } from "../GameIcon";
import { Countdown } from "../bits";

/** What is going on in PvP: nothing, somebody who waits for an opponent, or a round that runs. */
export function usePvpPulse(): "quiet" | "waiting" | "running" {
  const s = usePvp();
  const r = roundOf(s, s.open);
  return useAt((now) => (!r || r.players === 0 ? "quiet" : !r.closeAt ? "waiting" : now < r.closeAt ? "running" : "quiet"));
}

/** One line on the home page while somebody is in a PvP round, because it takes two to play. */
export default function PvpNudge() {
  const s = usePvp();
  const { addr } = useSession();
  const pulse = usePvpPulse(), r = roundOf(s, s.open);
  if (!PVP_READY || !s.loaded || !r || pulse === "quiet") return null;
  const me = pulse === "waiting" && s.bets[r.id]?.[0]?.player === addr;
  return (
    <aside className="g-nudge" aria-label="PvP">
      <svg viewBox="0 0 196 66" aria-hidden="true"><path d={TILE} className={me ? "cool" : "warm"} /><path d={TILE} transform="translate(106 0)" className={pulse === "running" ? "warm" : "next"} /></svg>
      <p><b>{me ? "You're waiting for an opponent in PvP." : pulse === "waiting" ? "Somebody waits for an opponent in PvP." : <>A PvP round closes in <Countdown to={r.closeAt} />.</>}</b> <span>{me ? `Your ${eth(r.pot)} ETH is in round ${r.id}.` : pulse === "waiting" ? `${eth(r.pot)} ETH is on the ring. Join and the round starts.` : `${count(r.players, "player")}, ${eth(r.pot)} ETH in the pot.`}</span></p>
      <Link className="g-btn sm" to="/pvp">{me ? "Open the ring" : "Join"}</Link>
    </aside>
  );
}

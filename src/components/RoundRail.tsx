import { useNow, clock } from "../lib/clock";
import { useRounds } from "../lib/rounds";
import { TILE } from "./GameIcon";

const OPEN_MS = 15 * 60_000;
const A = 60;   // % of the rail where betting is open
const B = 74;   // % where the 30 closed seconds end

/** The rounds that exist right now, moving through the three stages of a round. */
export default function RoundRail() {
  const now = useNow();
  const { slots } = useRounds();
  const delay = 20_000;            // a settled round stays on the rail for a moment
  const live = slots.filter((s) => now < s.settleAt + delay + 20_000 && s.lockAt - now < OPEN_MS + 60_000).map((s) => {
    const done = Object.values(s.games).some((g) => g?.settled);
    if (now < s.lockAt) return { s, x: 2 + (A - 4) * (1 - Math.min(1, (s.lockAt - now) / OPEN_MS)), text: clock(s.lockAt - now), at: "open" };
    if (now < s.settleAt) return { s, x: A + (B - A) * (1 - (s.settleAt - now) / 30_000), text: clock(s.settleAt - now), at: "closed" };
    return { s, x: done ? 95 : Math.min(91, B + (91 - B) * ((now - s.settleAt) / delay)), text: done ? "Done" : "", at: done ? "done" : "wait" };
  }).filter((r) => r.at !== "done" || now < r.s.settleAt + delay + 20_000);

  return (
    <div className="g-rail">
      <div className="g-rail-track" aria-hidden="true">
        <i style={{ width: `${A}%` }} /><i style={{ width: `${B - A}%` }} /><i style={{ width: `${100 - B}%` }} />
        {live.map((r) => (
          <span key={r.s.key} className={`t ${r.at}`} style={{ left: `${r.x}%` }}>
            <b className="g-n">{r.text}</b>
            <svg width="30" height="22" viewBox="0 1 88 64"><path d={TILE} /></svg>
          </span>
        ))}
      </div>
      <ol>
        <li style={{ flexBasis: `${A}%` }}><h3>Open for about 15 minutes</h3><p>Five rounds run at once and a new one opens every 3 minutes. A guess costs 1 coin and earns 10 points.</p></li>
        <li style={{ flexBasis: `${B - A}%` }}><h3>Closed for 30 seconds</h3><p>The contract takes no more guesses.</p></li>
        <li style={{ flexBasis: `${100 - B}%` }}><h3>One block decides</h3><p>The one made in the round's last second. The coins go out in the same transaction, so there is nothing to claim.</p></li>
      </ol>
    </div>
  );
}

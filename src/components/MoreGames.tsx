import React from "react";
import { MARKETS } from "../lib/markets";
import { PAYS } from "../lib/payout";
import { PVP_READY } from "../lib/contracts";
import { Link } from "../lib/router";
import type { ModeId } from "../lib/modes";
import { calm } from "../charts/common";
import { usePvpPulse } from "./pvp/Nudge";
import GameArt, { type Art } from "./GameArt";

/** All the other games. Their pictures act out one after another, never all at once, and right away under the pointer. */
export default function MoreGames({ not }: { not: ModeId }) {
  const pulse = usePvpPulse();
  const list: Array<{ art: Art; name: string; pays: string; to: string }> = [
    ...MARKETS.filter((m) => m.id !== not).map((m) => ({ art: m.id as Art, name: m.label, pays: `${PAYS[m.id]}x`, to: `/market/${m.slug}` })),
    ...(PVP_READY ? [{ art: "pvp" as Art, name: "Play people", pays: pulse === "waiting" ? "1 is waiting" : pulse === "running" ? "Running now" : "PvP", to: "/pvp" }] : []),
  ];
  const [turns, setTurns] = React.useState<Record<string, number>>({});
  const [live, setLive] = React.useState("");
  const box = React.useRef<HTMLUListElement>(null);
  const play = React.useCallback((art: string) => { setTurns((t) => ({ ...t, [art]: (t[art] ?? 0) + 1 })); setLive(art); }, []);
  const names = list.map((x) => x.art).join();
  React.useEffect(() => {
    if (calm()) return;
    let i = 0;
    const arts = names.split(",");
    const id = setInterval(() => {
      if (document.hidden) return;
      for (let k = 0; k < arts.length; k++) {
        const at = i++ % arts.length, r = box.current?.children[at]?.getBoundingClientRect();
        if (r && r.top < window.innerHeight - 40 && r.bottom > 60) { play(arts[at]); return; }
      }
      setLive("");
    }, 2400);
    return () => clearInterval(id);
  }, [names, play]);
  return (
    <section className="g-wrap g-more-games">
      <div className="g-sec-head"><h2>More games</h2><p>The harder the guess, the bigger the win.</p></div>
      <ul ref={box}>
        {list.map((x) => (
          <li key={x.art}>
            <Link to={x.to} className={live === x.art ? "live" : ""} onPointerEnter={(e) => { if (e.pointerType === "mouse") play(x.art); }}>
              <GameArt art={x.art} turn={turns[x.art] ?? 0} />
              <b>{x.name}</b><span className={x.art === "pvp" && pulse !== "quiet" ? "hot" : ""}>{x.pays}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

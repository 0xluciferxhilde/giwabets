import React from "react";
import * as m from "framer-motion/m";
import { AnimatePresence } from "framer-motion";
import { BOXES_A_DAY, BOX_ROUNDS, RARITIES, refreshPvpMine, type Boxes } from "../../lib/pvp";
import { boxIn, useWrite } from "../../lib/useWrite";
import { useSession } from "../../lib/session";
import { sounds } from "../../lib/sounds";
import { count } from "../../lib/markets";
import { Link } from "../../lib/router";
import { TILE } from "../GameIcon";
import { Progress } from "../Mint";
import Roll from "../../ui/Roll";

/** Every tenth round earns a box with points in it. `allowed` is false until PvP may give out points. */
export default function MysteryBox({ boxes, loaded, allowed }: { boxes: Boxes; loaded: boolean; allowed: boolean }) {
  const { addr, refetchPurse } = useSession();
  const { pvpDo, phase, needsSwitch } = useWrite();
  const [got, setGot] = React.useState<{ number: number; rarity: number; points: number } | null>(null);
  const [msg, setMsg] = React.useState<string | null>(null);
  const [switched, setSwitched] = React.useState(false);
  React.useEffect(() => { setGot(null); setMsg(null); }, [addr]);
  const inBox = boxes.played % BOX_ROUNDS, waiting = Math.floor(boxes.played / BOX_ROUNDS) - boxes.opened, full = boxes.today >= BOXES_A_DAY;
  const open = async () => {
    setMsg(null); setGot(null); setSwitched(needsSwitch);
    const r = await pvpDo("openBox");
    refreshPvpMine(); refetchPurse();
    if (r.ok === false) { setMsg(r.message); return; }
    const box = boxIn(r.logs);
    if (box) { setGot(box); sounds.box(); }
  };
  return (
    <section className="g-dock-box g-pvp-box" aria-label="Mystery Box">
      <div className="top"><h2 className="g-h3">Mystery Box</h2>{waiting > 0 && <span className="n">{waiting} to open</span>}</div>
      <AnimatePresence mode="wait" initial={false}>
        {got ? (
          <m.div key={got.number} className={`got r${got.rarity}`} initial={{ opacity: 0, rotateX: -70 }} animate={{ opacity: 1, rotateX: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.42, ease: [0.2, 0.9, 0.3, 1.2] }} role="status">
            <svg viewBox="0 1 88 64" aria-hidden="true"><path d={TILE} /></svg>
            <div><b className="g-n">+<Roll value={String(got.points)} /></b><span>points</span><em>{RARITIES[got.rarity].name}</em></div>
          </m.div>
        ) : (
          <m.div key="way" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}>
            <div className="way" role="img" aria-label={`${inBox} of ${BOX_ROUNDS} rounds played for the next box`}>{Array.from({ length: BOX_ROUNDS }, (_, i) => <svg key={i} viewBox="0 1 88 64"><path d={TILE} className={i < inBox || (waiting > 0 && inBox === 0) ? "on" : ""} /></svg>)}</div>
            <p className="g-muted">{!addr ? "Every tenth round you play earns a box with points in it, for your rank."
              : !loaded ? "Reading your rounds"
              : waiting > 0 ? `You have ${waiting === 1 ? "a box" : `${waiting} boxes`} to open.`
              : `${count(BOX_ROUNDS - inBox, "more round")} until your ${boxes.opened ? "next" : "first"} box. It holds points for your rank.`}</p>
          </m.div>
        )}
      </AnimatePresence>
      {phase !== "idle" ? <Progress phase={phase} switched={switched} />
        : waiting > 0 && (!allowed ? <p className="g-note">Boxes can be opened soon. Yours stays until then.</p>
          : <button className="g-btn wide" disabled={full} onClick={open}>{full ? "3 opened today, more after 00:00 UTC" : got ? "Open another box" : "Open a box"}</button>)}
      <div aria-live="polite">{msg && <p className="g-note warn">{msg}</p>}</div>
      <Link className="g-text-link g-small" to="/about#box">What can be in it</Link>
    </section>
  );
}

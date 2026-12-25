import React from "react";
import { BookOpen, Volume2, VolumeX } from "lucide-react";
import { PVP_READY } from "../lib/contracts";
import { TILES, backIf, eth, playersOf, refreshPvp, roundOf, usePvp, usePvpMine, type PvpRound } from "../lib/pvp";
import { usePvpStage } from "../lib/pvpWatch";
import { chainNow, useAt } from "../lib/clock";
import { useSession } from "../lib/session";
import { setSound, sounds, useSound, wake } from "../lib/sounds";
import { Link, useRoute } from "../lib/router";
import { useWide } from "../lib/ui";
import Ring from "../components/pvp/Ring";
import Middle from "../components/pvp/Middle";
import Ticket, { useSlip } from "../components/pvp/Ticket";
import MysteryBox from "../components/pvp/Boxes";
import Owner, { AllowBoxes, usePvpFacts } from "../components/pvp/Owner";
import { Mine, Past, Players, RoundDialog } from "../components/pvp/Lists";
import { useDraw, wasShown } from "../components/pvp/useDraw";
import Share from "../components/Share";
import Tabs from "../ui/Tabs";
import { Countdown, Empty, Skel } from "../components/bits";

type Info = "round" | "past" | "mine";
const NOTHING = Array<number>(TILES).fill(0);
/** A bet that leaves the wallet later than this before the end usually lands too late. */
const CLOSING_MS = 3000;

export default function PvpPage() {
  const state = usePvp(true);
  const { addr, connect } = useSession();
  const my = usePvpMine(addr);
  const facts = usePvpFacts();
  const wide = useWide();
  const [slip, setSlip] = useSlip();
  const [info, setInfo] = React.useState<Info>("round");
  const [one, setOne] = React.useState<PvpRound | null>(null);
  const { draw, land, dismiss } = useDraw(state);
  const { hash } = useRoute();
  React.useEffect(() => { if (hash === "#mine") { setInfo("mine"); document.getElementById("mine")?.scrollIntoView(); } }, [hash]);

  const round = roundOf(state, state.open);
  const list = React.useMemo(() => (round ? playersOf(round, state.bets[round.id]) : []), [round, state.bets]);
  const mine = list.find((p) => p.player === addr)?.staked ?? NOTHING;
  const closed = useAt((now) => !!round?.closeAt && now >= round.closeAt - CLOSING_MS);

  // while a round is drawn, the ring and the list under it show that round
  const shown = draw?.round ?? round;
  const shownList = React.useMemo(() => (draw ? playersOf(draw.round, state.bets[draw.round.id]) : list), [draw?.round, state.bets, list]);
  const shownMine = shownList.find((p) => p.player === addr)?.staked ?? NOTHING;
  const landed = !!draw?.landed;

  usePvpStage((id) => document.visibilityState === "visible" && (draw?.id === id || wasShown(id)));
  React.useEffect(() => {
    const on = () => wake();
    window.addEventListener("pointerdown", on);
    window.addEventListener("keydown", on);
    return () => { window.removeEventListener("pointerdown", on); window.removeEventListener("keydown", on); };
  }, []);

  // the next round is open as soon as the chain's clock has passed the end of this one
  const end = round?.closeAt ?? 0;
  React.useEffect(() => {
    if (!end) return;
    const timers = [1300, 2300, 3300].map((late) => setTimeout(refreshPvp, Math.max(0, end + late - chainNow())));
    return () => timers.forEach(clearTimeout);
  }, [end]);

  // somebody joined a round this wallet waits in
  const waited = React.useRef(0);
  const inIt = mine.some((x) => x > 0);
  React.useEffect(() => {
    if (!round) return;
    if (!round.closeAt) waited.current = inIt ? round.id : 0;
    else if (waited.current === round.id) { waited.current = 0; sounds.start(); }
  }, [round, inIt]);

  const onLand = () => {
    land();
    if (!draw?.tile) return;
    sounds.land();
    if (backIf(draw.round.onTile, shownMine, draw.tile, draw.round.matched) > shownMine.reduce((s, x) => s + x, 0)) sounds.win();
  };
  // picking tiles again puts a finished draw away
  const pick = (tiles: number[]) => { if (landed) dismiss(); setSlip({ tiles }); };
  React.useEffect(() => { if (landed && slip.tiles.length) dismiss(); }, [landed, slip.tiles, dismiss]);

  const ticket = <Ticket state={state} mine={mine} slip={slip} onSlip={setSlip} closed={closed} />;
  const side = <><MysteryBox boxes={my.boxes} loaded={my.loaded} allowed={facts?.allowed ?? true} /><Owner state={state} /></>;

  return (
    <main className="g-main g-pvp" id="main">
      <div className="g-wrap">
        <header className="g-page-head g-pvp-head">
          <h1>Pick a number from 1 to 30</h1>
          <p className="g-lead">You play against other people here, with test ETH, which is free and has no value. When the clock runs out, one number is drawn. Whoever is on it wins from all the others. If nobody is, everybody gets everything back.</p>
          <div className="g-row"><Share what="PvP" label="Invite an opponent" /><Link className="g-btn line sm" to="/about"><BookOpen size={16} />How it works</Link></div>
        </header>

        <AllowBoxes />
        {!PVP_READY ? <div className="g-panel"><Empty title="PvP opens soon">Its contract isn't on GIWA Sepolia yet. The 8 games are open in the meantime.</Empty></div> : (
          <div className={`g-dock-layout${wide ? " wide" : ""}`}>
            <div className="g-dock-main">
              <section className="g-panel g-pvp-stage" aria-label="Ring">
                <div className="g-pvp-top">
                  <p><b>{shown ? `Round ${shown.id}` : <Skel w={70} />}</b>{draw && round ? <span>{round.closeAt ? <>Round {round.id} closes in <Countdown to={round.closeAt} /></> : `Round ${round.id} takes bets`}</span> : null}</p>
                  <div><Link to="/about#bonanza" className="pot" data-tip="1 in 20 winning rounds adds this pot to the win, up to doubling it"><span>Bonanza<i> pot</i></span><b className="g-n">{state.loaded ? `${eth(state.bonanzaPot)} ETH` : "–"}</b></Link><SoundSwitch /></div>
                </div>
                <Ring onTile={shown?.onTile ?? NOTHING} mine={shownMine} picked={draw ? [] : slip.tiles} onPick={pick} disabled={!!draw && !landed} draw={draw} onLand={onLand}>
                  <Middle state={state} round={round} draw={draw} onNext={dismiss} />
                </Ring>
                <p className="g-legend"><span><i className="key cool" />Your ETH</span><span><i className="key warm" />Other players' ETH</span><span><i className="key pick" />Picked</span></p>
              </section>
              {state.error && <p className="g-note warn" role="status">GIWA Sepolia doesn't answer right now. What you see here can be a little old, and it catches up by itself.</p>}

              {!wide && <section className="g-dock-box" aria-label="Your bet">{ticket}</section>}

              <section className="g-info" id="mine">
                <Tabs label="Rounds" items={[{ id: "round", label: shown ? `Round ${shown.id}` : "This round", count: shown?.players || undefined }, { id: "past", label: "Past rounds" }, { id: "mine", label: "Your rounds" }]} value={info} onChange={setInfo} />
                {info === "round" && (!state.loaded ? <Skel w="100%" h={80} />
                  : shown && shownList.length ? <Players list={shownList} round={shown} addr={addr} />
                  : <Empty title="Nobody is in this round yet">Pick your tiles and be the first. If nobody joins, you can take your ETH back at any time.</Empty>)}
                {info === "past" && <Past state={state} onOpen={setOne} />}
                {info === "mine" && <Mine rounds={my.rounds} loaded={my.loaded} addr={addr} onOpen={(r) => { if (r.over) setOne(r); else setInfo("round"); }} connect={connect} />}
              </section>
              {!wide && side}
            </div>
            {wide && <aside className="g-dock" aria-label="Your bet"><div className="g-dock-in"><div className="g-dock-box">{ticket}</div>{side}</div></aside>}
          </div>
        )}
      </div>
      {one && <RoundDialog round={one} addr={addr} onClose={() => setOne(null)} />}
    </main>
  );
}

function SoundSwitch() {
  const on = useSound();
  return <button className="g-icon" onClick={() => setSound(!on)} aria-pressed={on} aria-label="Sound" data-tip={on ? "Turn the sound off" : "Turn the sound on"}>{on ? <Volume2 size={18} /> : <VolumeX size={18} />}</button>;
}

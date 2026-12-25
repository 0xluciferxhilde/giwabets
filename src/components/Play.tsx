import React from "react";
import { MARKET, fmtLine, num, onRoof, rolledIn, showPick, withLine, type Market } from "../lib/markets";
import { CLOSEST_REACH, farFrom, pickError, rolled, type ModeId } from "../lib/modes";
import { CLOSING_MS, openSlots, phaseOf, useRounds } from "../lib/rounds";
import { chainNow, clock, timeOf, useAt, useNow } from "../lib/clock";
import { GBP_PER_BET, PAYS, STAKE, fmt } from "../lib/payout";
import { useTotals } from "../lib/coins";
import { useSession } from "../lib/session";
import { useVerdict } from "../lib/settle";
import { useBet } from "../lib/useBet";
import { useTry } from "../lib/useTry";
import { openOverlay, setTarget, useTarget, type Verdict } from "../lib/ui";
import { EXPLORER_URL } from "../lib/config";
import { FREE_MINT } from "../lib/contracts";
import { Link } from "../lib/router";
import type { From, Show } from "../lib/roof";
import { calm } from "../charts/common";
import Tick from "../ui/Tick";
import Roof from "./Roof";
import Pick, { Picked } from "./Pick";
import { Progress } from "./Mint";

/** A bet of this wallet that still waits for its number. */
type Waiting = { roundId: number; pick: string; settleAt: number; target: number; line: number | null; hash?: string };

/** One game, from the question to the result. The roof above says the same in numbers: the last ones, then the clock,
 *  then the number itself. With coins a tap picks and the button below bets; without, a tap is a free try. */
export default function Play({ mode, asked = null, above }: { mode: ModeId; /** a round named in the address */ asked?: number | null; above?: React.ReactNode }) {
  const { slots, loaded } = useRounds();
  const { addr, waking, purse, bets, history, refetchBets, connect } = useSession();
  const limit = useTotals()?.pointBetsPerDay ?? 0;
  const target = useTarget();
  const bet = useBet(mode), free = useTry(mode);
  const [verdict, setVerdict] = React.useState<Verdict | null>(null);
  /** the player went on to another round while one is still waiting */
  const [on, setOn] = React.useState(false);
  const tap = React.useRef(0.5);
  const title = React.useRef<HTMLHeadingElement>(null);

  // the page and what stands below it talk about the same game and round
  React.useEffect(() => {
    setTarget({ mode, key: asked ?? (target?.mode === mode ? target.key : null), pick: target?.mode === mode ? target.pick : "" });
    // only when the page opens or the address names another round
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, asked]);
  const t = target?.mode === mode ? target : { mode, key: asked, pick: "" };
  const has = (round: number) => bets.some((b) => b.mode === mode && b.roundId === round) || bet.placed?.round.id === round;

  // the round to play: the chosen one, or the first that has time left and no bet of this wallet
  const auto = useAt((now) => { const open = openSlots(slots, now).filter((s) => now < s.lockAt - CLOSING_MS); return (open.find((s) => !has(s.id)) ?? null)?.key ?? null; });
  const chosen = useAt((now) => { const s = slots.find((x) => x.key === t.key); return s && now < s.lockAt - CLOSING_MS && !has(s.id) ? s.key : null; });
  const slot = slots.find((s) => s.key === (chosen ?? auto)) ?? null;
  const round = slot?.games[mode] ?? null;
  // a free try needs the limit of a round, whether that one still takes bets or not
  const line = round?.line ?? [...slots].reverse().find((s) => s.games[mode]?.line != null)?.games[mode]?.line ?? null;
  const market = withLine(MARKET[mode], line);

  /* what this wallet waits for in this game, the soonest first */
  const waiting = React.useMemo<Waiting[]>(() => {
    const list: Waiting[] = bets.filter((b) => b.mode === mode && !b.settled && !b.overdue).map((b) => ({ ...b, hash: bet.placed?.round.id === b.roundId ? bet.placed.hash : undefined }));
    const p = bet.placed;
    if (p && p.round.mode === mode && !bets.some((b) => b.mode === mode && b.roundId === p.round.id)) list.push({ roundId: p.round.id, pick: p.pick, settleAt: p.round.settleAt, target: p.round.target, line: p.round.line, hash: p.hash });
    return list.sort((a, b) => a.settleAt - b.settleAt);
  }, [bets, bet.placed, mode]);
  // between the moment a bet is decided and its block is read, the page stays with it
  const [let_go, letGo] = React.useState(0);
  const held = React.useRef<Waiting | null>(null);
  const just = held.current && held.current.roundId !== let_go && bets.some((b) => b.mode === mode && b.roundId === held.current!.roundId && b.state === "settled") ? held.current : null;
  const focus = just ?? waiting[0] ?? null;
  React.useEffect(() => { held.current = focus; });
  React.useEffect(() => { if (!just) return; const id = setTimeout(() => letGo(just.roundId), 5000); return () => clearTimeout(id); }, [just]);

  useVerdict(mode, (v) => {
    if (bet.busy || free.now) return false;
    letGo(v.roundId);
    setVerdict(v);
    return true;
  });
  // the engine settles a round one to three seconds after its block
  React.useEffect(() => {
    if (!focus) return;
    const ids = [1200, 2300, 3500, 5000, 7500].map((late) => setTimeout(refetchBets, Math.max(0, focus.settleAt + late - chainNow())));
    return () => ids.forEach(clearTimeout);
  }, [focus?.roundId, focus?.settleAt, refetchBets]);

  // without its bets nobody knows which rounds this wallet is in already
  const reading = waking || (!!addr && (!purse || !history.loaded));
  const coins = !reading && !!addr && purse!.gbets >= STAKE;
  const view = verdict ? "over" : free.now ? (free.now.got ? "tried" : "trying") : focus && !on && chosen == null ? "wait" : "ask";
  const err = pickError(MARKET[mode], t.pick);
  const phase = useAt((now) => (round ? phaseOf(round, now) : null));

  const up = () => { if (window.scrollY > 60) window.scrollTo({ top: 0, behavior: calm() ? "auto" : "smooth" }); };
  // whoever plays with the keyboard stays in the middle of things when the buttons change
  const moved = React.useRef(false);
  React.useEffect(() => { if (moved.current) { moved.current = false; title.current?.focus({ preventScroll: true }); } }, [view]);
  const go = (fn: () => void) => { moved.current = true; fn(); };

  const tryIt = (pick: string) => go(() => { up(); void free.start(pick, line); });
  const pick = (p: string, el: HTMLElement | null) => {
    if (el) { const r = el.getBoundingClientRect(); tap.current = (r.left + r.width / 2) / window.innerWidth; }
    bet.clear();
    setTarget({ mode, key: t.key, pick: p });
    if (el && market.sides && !coins && !reading) tryIt(p);
  };
  const place = async () => {
    if (!round || err || !coins || phase !== "open") return;
    moved.current = true;
    if (await bet.place(round, t.pick)) { setOn(false); setTarget({ mode, key: null, pick: "" }); up(); }
  };
  const again = () => go(() => { setVerdict(null); free.stop(); setOn(true); setTarget({ mode, key: null, pick: "" }); });
  const next = () => go(() => { bet.forget(); setOn(true); setTarget({ mode, key: null, pick: "" }); });
  React.useEffect(() => { if (on && !waiting.length) setOn(false); }, [on, waiting.length]);

  /* ---- what the roof shows */
  const past = React.useMemo(() => slots.filter((s) => s.settleAt <= chainNow()).map((s) => rolledIn(s, mode)).filter((n): n is number => n != null).slice(-4).map((n) => onRoof(mode, n)), [slots, mode]);
  const got = verdict ? { number: rolled(mode, verdict.block), result: "", right: verdict.kind === "win", block: verdict.block.number, line: verdict.line } : free.now?.got ? { ...free.now.got, block: free.now.got.block.number, line: free.now.line } : null;
  const said = verdict ? plain(mode, verdict.pick, verdict.block.number) : free.now ? free.now.pick : view === "wait" ? plain(mode, focus!.pick, focus!.target) : t.pick;
  const shownLine = verdict ? verdict.line : free.now ? free.now.line : view === "wait" ? focus!.line : line;
  const about = withLine(MARKET[mode], shownLine);
  const points = limit && purse && purse.today > limit ? 0 : GBP_PER_BET;

  const words = got ? because(about, got.number, said, got.right) : null;
  const head = view === "ask" ? about.question
    : view === "wait" || view === "trying" ? `You said ${showPick(mode, said).toLowerCase()}`
    : got!.right ? (verdict ? "You won!" : "You were right!") : words!.title;

  return (
    <>
      <PlayRoof view={view} past={past} until={view === "trying" ? free.now!.at : view === "wait" ? focus!.settleAt : 0} text={got ? onRoof(mode, got.number) : ""} right={!!got?.right} tap={tap} />
      {above}
      <section className="g-wrap g-play" aria-labelledby="g-q">
        <div className="g-say">
          <h1 id="g-q" ref={title} tabIndex={-1} className={head.length > 15 ? "long" : ""}>{head}</h1>
          <p className="g-lead">
            {view === "ask" ? (
              !coins && !reading ? <>{market.soon} {market.wins}</>
              : round ? <>{market.what} lands {chosen != null && chosen !== auto ? `at ${timeOf(round.settleAt)}, ` : ""}in <Left to={round.settleAt} />. {market.wins}</>
              : loaded ? <>No round is open right now. New ones normally open every 3 minutes, and this page updates by itself.</> : <>{market.soon} {market.wins}</>
            ) : view === "wait" ? <Meanwhile to={focus!.settleAt} />
              : view === "trying" ? <>This is a free try. Its number comes from a GIWA block that hasn't been made yet, so nobody knows it.</>
              : verdict ? <>{words!.why} {verdict.kind === "win" ? `${fmt(verdict.payout)} coins are in your wallet${points ? `, plus ${points} points` : ""}.` : `That guess cost ${STAKE} coin.${points ? ` You still get ${points} points.` : ""}`}</>
              : <>{words!.why} {got!.right ? `It was a free try. With coins you'd have won ${PAYS[mode]}.` : "It was a free try, so it cost nothing."}</>}
          </p>
          <p className="g-free"><FreeMark />{view === "ask" && !coins && !reading ? "Free to try, no wallet needed" : "Free coins, no real money"}</p>
          <p className="g-sr" role="status">{view === "ask" ? "" : view === "wait" || view === "trying" ? `${head}. The number lands soon.` : `${head} ${words!.why}`}</p>
        </div>

        <div className={`g-do ${view}${coins || reading ? " coins" : ""}`}>
          {view === "ask" ? (
            <>
              <Pick market={market} pick={t.pick} onPick={pick} disabled={bet.busy} />
              {(bet.busy || coins || reading || !market.sides) && (
                <div className={`g-go${market.sides ? "" : " stay"}`}>
                  {bet.busy ? <Progress phase={bet.phase} switched={bet.switched} />
                    : !coins && !reading ? <button className="g-btn xl wide" disabled={!!err} onClick={() => tryIt(t.pick)}>{err ?? "Try it free"}</button>
                    : (
                      <button className="g-btn xl wide" disabled={!!err || !coins || phase !== "open"} onClick={place}>
                        {reading ? "Reading your wallet" : !round ? (loaded ? "No round is open" : "One moment") : err ? `${err} first` : phase !== "open" ? "One moment, the next round is coming" : `Play ${showPick(mode, t.pick).toLowerCase()} for ${STAKE} coin`}
                      </button>
                    )}
                </div>
              )}
              <div className="g-go-more">
                <div aria-live="polite">{(bet.msg ?? free.msg) && <p className="g-note warn">{bet.msg ?? free.msg}</p>}</div>
                {coins || reading ? <p className="g-hint both"><span><b className="r">Right:</b> you get {PAYS[mode]} coins</span><span><b>Wrong:</b> you lose {STAKE} coin</span></p>
                  : <p className="g-hint">{!addr ? <>Want to win coins? <Link className="g-text-link" to="/mint">Get {fmt(FREE_MINT)} for free</Link> or <button className="g-text-link" onClick={connect}>connect your wallet</button>.</>
                    : purse!.mintedAt ? "You're out of coins, but you can still try it for free." : <>You have no coins yet. <Link className="g-text-link" to="/mint">Get {fmt(FREE_MINT)} for free</Link></>}</p>}
                {chosen != null && chosen !== auto && <p className="g-hint"><button className="g-text-link" onClick={() => setTarget({ ...t, key: null })}>Play the next number instead</button></p>}
              </div>
            </>
          ) : view === "wait" ? (
            <>
              <Picked market={about} pick={said} />
              <div className="g-in">
                <Tick size={44} still={!focus!.hash} />
                <p><b>You're in for {STAKE} coin.</b><span>If you're right, you get {PAYS[mode]}.{focus!.hash && <> <a className="g-text-link" href={`${EXPLORER_URL}/tx/${focus!.hash}`} target="_blank" rel="noreferrer">See it on the chain</a></>}</span></p>
                {auto != null && coins && <button className="g-btn soft" onClick={next}>Play the next one too</button>}
              </div>
            </>
          ) : view === "trying" ? <Picked market={about} pick={said} />
            : (
              <>
                <Picked market={about} pick={said} result={{ number: onRoof(mode, got!.number), answer: about.sides?.find((s) => (s.pick === said) === got!.right)?.pick ?? "", right: got!.right }} />
                <div className="g-end">
                  {!verdict && !coins && !purse?.mintedAt && <Link className="g-btn xl ac" to="/mint">Get {fmt(FREE_MINT)} free coins</Link>}
                  <button className={`g-btn xl${!verdict && !coins && !purse?.mintedAt ? " soft" : ""}`} onClick={again}>{verdict ? "Play again" : "Try again"}</button>
                </div>
                <p className="g-hint"><button className="g-text-link" onClick={() => openOverlay({ kind: "block", n: got!.block, mode, line: got!.line })}>Check this number yourself</button></p>
              </>
            )}
          {view === "ask" && waiting.length > 0 && <p className="g-hint wait">{waiting.map((w) => <span key={w.roundId}>You said <b>{showPick(mode, plain(mode, w.pick, w.target)).toLowerCase()}</b>, it lands in <Left to={w.settleAt} />. </span>)}</p>}
        </div>
      </section>
    </>
  );
}

/** Perfect Block is bet as a block number and shown as 1 to 50. */
const plain = (mode: ModeId, pick: string, target: number) => (mode === "perfectblock" && Number(pick) > 50 ? String(Number(pick) - target + 1) : pick);
const Left = ({ to }: { to: number }) => <b className="g-n">{clock(to - useNow())}</b>;

function Meanwhile({ to }: { to: number }) {
  const over = useNow() >= to;
  return over ? <>The clock has run out. The roof turns to the number in a second or two.</>
    : <>The clock on the roof runs until the number lands. You can close this page: if you're right, the coins come by themselves.</>;
}

/** The result in one sentence, e.g. "84 is even, and you said even." */
function because(m: Market, n: number, said: string, right: boolean): { title: string; why: string } {
  const you = showPick(m.id, said).toLowerCase();
  if (m.id === "txou" || m.id === "gasou") {
    const is = m.sides!.find((s) => (s.pick === said) === right)!.label.toLowerCase(), much = m.id === "txou" ? `${num(n)} ${n === 1 ? "transaction" : "transactions"}` : `${fmtLine("gasou", n)} gas`;
    return { title: `It was ${is}`, why: `The block had ${much}. That is ${is}, and you said ${you}.` };
  }
  if (m.sides) { const is = m.sides.find((s) => (s.pick === said) === right)!.label.toLowerCase(); return { title: `It's ${n}`, why: `${n} is ${is}, and you said ${you}.` }; }
  if (m.id === "closest") { const off = farFrom(Number(said), n); return { title: `It's ${n}`, why: off === 0 ? `${n} came up, exactly what you said.` : `${n} came up and you said ${you}. That is ${off} away${right ? ", close enough." : `, and ${CLOSEST_REACH} is the most that wins.`}` }; }
  return { title: `It's ${n}`, why: right ? `${n} came up, exactly what you said.` : `${n} came up, and you said ${you}.` };
}

const FreeMark = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="11" /><path d="M7 12.4l3.4 3.3L17 9" /></svg>;

/** Follows the clock on its own, so that a second passing doesn't touch the rest of the page. */
function PlayRoof({ view, past, until, text, right, tap }: { view: string; past: string[]; until: number; text: string; right: boolean; tap: React.RefObject<number> }) {
  const now = useNow();
  const counting = view === "wait" || view === "trying";
  const before = React.useRef("");
  const first = before.current !== view;
  React.useEffect(() => { before.current = view; }, [view]);
  const left = until - now;
  const show: Show = view === "ask" ? { kind: "past", past }
    : counting ? (left > 0 ? { kind: "text", text: clock(left), tone: "lit" } : { kind: "text", text: "?", tone: "hot" })
    : { kind: "text", text, tone: right ? "hot" : "lit", wave: right };
  const from: From = view === "ask" ? (before.current ? { x: 1, y: 0.5, slow: 9 } : null) : counting ? (first ? { x: tap.current ?? 0.5, y: 1.3, slow: 13 } : { x: 0.5, y: 0.5, slow: 5 }) : { x: 0.5, y: 0.5, slow: right ? 18 : 10 };
  const label = view === "ask" ? (past.length ? `The last numbers were ${past.join(", ")}. The next one is still open.` : "The next number is still open.")
    : counting ? (left > 0 ? `The number lands in ${clock(left)}` : "The number is about to show") : `The number is ${text}`;
  return <Roof show={show} from={from} label={label} />;
}

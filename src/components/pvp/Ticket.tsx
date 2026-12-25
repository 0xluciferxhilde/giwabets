import React from "react";
import { AnimatePresence } from "framer-motion";
import * as m from "framer-motion/m";
import { X } from "lucide-react";
import { useWrite, type Phase } from "../../lib/useWrite";
import { useSession } from "../../lib/session";
import { FEE_PERCENT, TILES, TILE_NUMBERS, backIf, eth, refreshPvp, refreshPvpMine, roundOf, tilesText, type PvpState } from "../../lib/pvp";
import { expectRound } from "../../lib/pvpWatch";
import { fmtEth } from "../../lib/payout";
import { sounds } from "../../lib/sounds";
import { Link, navigate } from "../../lib/router";
import { toast } from "../../ui/Toasts";
import Tick from "../../ui/Tick";
import { Progress } from "../Mint";
import { Countdown, Skel } from "../bits";

/** What is picked but not bet yet. It outlives the page, so a look at another one doesn't lose it. */
export type Slip = { tiles: number[]; amount: string };
let kept: Slip = { tiles: [], amount: "0.01" };
export function useSlip() {
  const [slip, set] = React.useState<Slip>(kept);
  const change = React.useCallback((patch: Partial<Slip>) => { kept = { ...kept, ...patch }; set(kept); }, []);
  return [slip, change] as const;
}
/** The amount in gwei, or null while it isn't a number. */
const gweiOf = (text: string) => { const n = Number(text.replace(",", ".")); return text.trim() !== "" && Number.isFinite(n) && n >= 0 ? Math.round(n * 1e9) : null; };
const textOf = (gwei: number) => String(Number((gwei / 1e9).toFixed(9)));
/** left in the wallet by "Max": far more than the gas for a few bets */
const FOR_GAS = 200_000;

export default function Ticket({ state, mine, slip, onSlip, closed }: {
  state: PvpState; /** this wallet's ETH on each tile of the open round */ mine: number[]; slip: Slip; onSlip: (patch: Partial<Slip>) => void;
  /** the round has closed and the next one isn't open on the chain yet */ closed: boolean;
}) {
  const { addr, purse, connect, refetchPurse } = useSession();
  const { pvpBet, pvpDo, phase, needsSwitch } = useWrite();
  const round = roundOf(state, state.open);
  const [msg, setMsg] = React.useState<string | null>(null);
  const [placed, setPlaced] = React.useState<{ round: number; tiles: number[]; each: number } | null>(null);
  const [job, setJob] = React.useState<{ what: "bet" | "back"; switched: boolean } | null>(null);
  const [last, setLast] = React.useState<Slip | null>(null);
  const sending = React.useRef(false);
  const alive = React.useRef(true);
  React.useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  React.useEffect(() => { setPlaced(null); setMsg(null); }, [addr]);
  React.useEffect(() => setPlaced((p) => (p && p.round !== state.open ? null : p)), [state.open]);
  React.useEffect(() => setMsg(null), [slip]);

  const { tiles } = slip, each = gweiOf(slip.amount), total = (each ?? 0) * tiles.length;
  const inIt = mine.reduce((s, x) => s + x, 0), alone = inIt > 0 && round?.players === 1;
  const have = purse ? Math.floor(purse.eth * 1e9) : null;
  const err = each == null ? "Enter an amount" : each < state.minBet ? `At least ${eth(state.minBet)} ETH per tile` : tiles.length === 0 ? "Pick your tiles" : have != null && total > have ? "You don't have that much ETH" : null;
  const busy = phase !== "idle";

  const run = async (what: "bet" | "back", go: () => ReturnType<typeof pvpBet>, done: () => void) => {
    if (sending.current) return;
    sending.current = true;
    setMsg(null);
    setJob({ what, switched: needsSwitch });
    const r = await go();
    sending.current = false;
    refreshPvp(); refreshPvpMine(); refetchPurse();
    if (r.ok === true) done();
    else if (alive.current) setMsg(r.message);
    else toast({ tone: "warn", title: what === "bet" ? "PvP bet not placed" : "Nothing came back", body: r.message, ms: 10_000 });
  };
  const bet = () => {
    if (err || each == null || closed || !addr) return;
    const id = state.open, picked = tiles;
    void run("bet", () => pvpBet(id, picked, each), () => {
      expectRound(addr, id);
      sounds.placed();
      // the page may have been left while the wallet was open
      if (!alive.current) toast({ tone: "win", title: "Bet placed", body: `${eth(each * picked.length)} ETH in PvP round ${id}.`, action: { label: "Open PvP", run: () => navigate("/pvp") } });
      setPlaced({ round: id, tiles: picked, each });
      setLast({ tiles: picked, amount: slip.amount });
      onSlip({ tiles: [] });
    });
  };
  const back = () => void run("back", () => pvpDo("takeBack", BigInt(state.open)), () => { setPlaced(null); toast({ tone: "info", title: `Your ${eth(inIt)} ETH came back`, body: "You were still alone in the round, so all of it is in your wallet again." }); });

  const quick: Array<[string, () => number[]]> = [["Odd", () => TILE_NUMBERS.filter((t) => t % 2)], ["Even", () => TILE_NUMBERS.filter((t) => t % 2 === 0)], ["All", () => TILE_NUMBERS], ["Lucky 3", () => lucky(3)]];

  if (placed && placed.round === state.open) return (
    <m.div className="g-ticket g-stub cool" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }}>
      <div className="g-stub-top">
        <Tick size={80} />
        <h2 className="g-h3">Bet placed</h2>
        <p className="big">{eth(placed.each * placed.tiles.length)} ETH</p>
      </div>
      <dl className="g-lines">
        <div><dt>{placed.tiles.length === 1 ? "Your tile" : "Your tiles"}</dt><dd>{tilesText(placed.tiles)}</dd></div>
        <div><dt>Round {state.open}</dt><dd className="g-n">{round?.closeAt ? <>closes in <Countdown to={round.closeAt} /></> : "waits for a second player"}</dd></div>
      </dl>
      <p className="g-note">{round?.closeAt ? "The result shows up in the ring a few seconds after the round closes. If you win, the ETH goes straight to your wallet." : "Share the page to find an opponent. Until somebody joins, you can take your ETH back."}</p>
      {busy && job?.what === "back" ? <Progress phase={phase} switched={job.switched} /> : (
        <div className="g-row">
          <button className="g-btn soft" onClick={() => setPlaced(null)}>Bet on more tiles</button>
          {alone && <button className="g-btn line" onClick={back}>Take it back</button>}
        </div>
      )}
      <div aria-live="polite">{msg && <p className="g-note warn">{msg}</p>}</div>
    </m.div>
  );

  return (
    <div className="g-ticket">
      <div className="g-pvp-slip-head">
        <h2 className="g-h3">Your bet</h2>
        <span className="g-n">Round {state.open}</span>
      </div>

      {inIt > 0 && (
        <div className="g-pvp-in">
          <p><Tick size={26} still /><span><b>{eth(inIt)} ETH</b> of yours {tiles.length || !alone ? "is" : "waits"} on {tilesText(TILE_NUMBERS.filter((t) => mine[t - 1] > 0))}</span></p>
          {alone && !busy && <button className="g-btn line sm" onClick={back}>Take it back</button>}
        </div>
      )}

      <div>
        <div className="g-pvp-label"><span>{tiles.length ? `${tiles.length} ${tiles.length === 1 ? "tile" : "tiles"}` : "Tiles"}</span>{tiles.length > 0 && <button onClick={() => onSlip({ tiles: [] })}>Clear</button>}</div>
        <div className="g-pvp-picks">
          {tiles.length === 0 ? <p>Tap tiles in the ring, or start with one of these.</p>
            : tiles.length > 12 ? <p><b>{tilesText(tiles)}</b></p>
            : <ul aria-label="Your tiles"><AnimatePresence mode="popLayout" initial={false}>{tiles.map((t) => (
              <m.li key={t} layout initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.6 }} transition={{ duration: 0.16 }}>
                <button onClick={() => onSlip({ tiles: tiles.filter((x) => x !== t) })} aria-label={`Remove tile ${t}`}><b className="g-n">{t}</b><X size={12} /></button>
              </m.li>))}</AnimatePresence></ul>}
        </div>
        <div className="g-shorts">
          {quick.map(([label, list]) => <button key={label} onClick={() => { sounds.pick(); onSlip({ tiles: list() }); }}>{label}</button>)}
          {last && tiles.length === 0 && <button onClick={() => { sounds.pick(); onSlip(last); }}>Last bet</button>}
        </div>
      </div>

      <div className="g-num">
        <label htmlFor="g-pvp-each">On each tile, from {eth(state.minBet)} ETH</label>
        <div className="g-num-row g-pvp-each">
          <input id="g-pvp-each" inputMode="decimal" autoComplete="off" value={slip.amount} onChange={(e) => onSlip({ amount: e.target.value.replace(/[^\d.,]/g, "").slice(0, 12) })} onKeyDown={(e) => { if (e.key === "Enter") bet(); }} aria-invalid={each != null && each < state.minBet || undefined} />
          <span>ETH</span>
        </div>
        <div className="g-shorts">
          {[1e7, 1e8, 1e9].map((x) => <button key={x} onClick={() => onSlip({ amount: textOf((each ?? 0) + x) })}>+{eth(x)}</button>)}
          <button onClick={() => onSlip({ amount: textOf(Math.max(state.minBet, Math.floor((each ?? 0) / 2))) })}>½</button>
          {have != null && tiles.length > 0 && <button onClick={() => onSlip({ amount: textOf(Math.max(0, Math.floor((have - FOR_GAS) / tiles.length))) })}>Max</button>}
        </div>
      </div>

      <Outlook state={state} mine={mine} tiles={tiles} each={each ?? 0} />

      <dl className="g-lines">
        <div><dt>{tiles.length > 1 && each ? `${tiles.length} tiles × ${eth(each)} ETH` : "Your bet"}</dt><dd className="g-n">{eth(total)} ETH</dd></div>
        {addr && <div><dt>In your wallet</dt><dd className="g-n">{purse ? `${fmtEth(purse.eth)} ETH` : <Skel w={62} />}</dd></div>}
      </dl>

      <div className="go">
        {busy ? <Progress phase={phase as Phase} switched={!!job?.switched} />
          : !state.loaded ? <button className="g-btn lg wide" disabled>Reading the round</button>
          : state.paused ? <button className="g-btn lg wide" disabled>PvP takes no bets right now</button>
          : !addr ? <button className="g-btn lg wide" onClick={connect}>Connect wallet to bet</button>
          : !purse ? <button className="g-btn lg wide" disabled>Reading your wallet</button>
          : have! < state.minBet ? <Link className="g-btn lg wide" to="/mint#eth">Get free test ETH</Link>
          : closed ? <button className="g-btn lg wide" disabled>The next round opens in a moment</button>
          : <button className="g-btn lg wide cool" disabled={!!err} onClick={bet}>{err ?? `Bet ${eth(total)} ETH`}</button>}
        <div aria-live="polite">{msg ? <p className="g-note warn">{msg}</p> : addr && purse && have! < state.minBet && <p className="g-note g-under">PvP is played with test ETH on GIWA Sepolia. It's free and has no value.</p>}</div>
      </div>
    </div>
  );
}

function lucky(n: number) {
  const left = [...TILE_NUMBERS], out: number[] = [];
  while (out.length < n) out.push(left.splice(crypto.getRandomValues(new Uint32Array(1))[0] % left.length, 1)[0]);
  return out.sort((a, b) => a - b);
}

/** What the bet comes back as, for each of the three ways a round can end, with what is on the tiles right now. */
function Outlook({ state, mine, tiles, each }: { state: PvpState; mine: number[]; tiles: number[]; each: number }) {
  const round = roundOf(state, state.open);
  const matched = round?.matched ?? state.matched;
  const plan = React.useMemo(() => {
    const picked = new Set(tiles), add = (list: number[]) => list.map((x, i) => x + (picked.has(i + 1) ? each : 0));
    const staked = add(mine), onTile = add(round?.onTile ?? mine.map(() => 0)), total = staked.reduce((s, x) => s + x, 0);
    if (!total) return null;
    const range = (list: number[]) => { const v = list.map((t) => backIf(onTile, staked, t, matched)); return { n: list.length, low: Math.min(...v), high: Math.max(...v) }; };
    const yours = TILE_NUMBERS.filter((t) => staked[t - 1] > 0), others = TILE_NUMBERS.filter((t) => onTile[t - 1] > 0 && !staked[t - 1]);
    return { total, yours: range(yours), others: others.length ? range(others) : null, empty: TILES - yours.length - others.length, alone: onTile.every((x, i) => x === staked[i]) };
  }, [tiles, each, mine, round, matched]);
  if (!plan) return (
    <div className="g-payoff g-pvp-out">
      <p className="only">The players on the tile that is drawn win ETH from all the other tiles. If nobody is on it, everybody gets everything back.</p>
    </div>
  );
  const about = (gwei: number) => (gwei / 1e9).toLocaleString("en-US", { maximumSignificantDigits: 3 });
  const span = (r: { low: number; high: number }) => (about(r.low) === about(r.high) ? about(r.high) : `${about(r.low)} to ${about(r.high)}`);
  return (
    <div className="g-payoff g-pvp-out">
      <h3>You get back, if the number is on</h3>
      <div><i className="key cool" /><span>{plan.yours.n === 1 ? "Your tile" : "Your tiles"}<em className="g-n">{plan.yours.n} in 30</em></span><b>{span(plan.yours)} ETH</b></div>
      {plan.others && <div className="low"><i className="key warm" /><span>Others' tiles<em className="g-n">{plan.others.n} in 30</em></span><b>{span(plan.others)} ETH</b></div>}
      {plan.empty > 0 && <div className="low"><i className="key none" /><span>An empty tile<em className="g-n">{plan.empty} in 30</em></span><b>{about(plan.total)} ETH</b></div>}
      <p>{plan.alone ? "Nobody else is in yet. Your win grows with every player who joins." : `With the bets of right now, after the ${FEE_PERCENT}% fee on winnings.`}</p>
    </div>
  );
}

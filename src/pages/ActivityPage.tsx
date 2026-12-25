import React from "react";
import { useRounds } from "../lib/rounds";
import { loadOlder, useFeed } from "../lib/bets";
import { MARKETS, count, num } from "../lib/markets";
import { whenOf } from "../lib/clock";
import { Link, navigate, useRoute } from "../lib/router";
import type { ModeId } from "../lib/modes";
import Tabs from "../ui/Tabs";
import ResultsTable from "../components/ResultsTable";
import BetList from "../components/BetList";
import { Empty } from "../components/bits";

type Tab = "results" | "bets";
type Show = "all" | "open" | "won";

/** Everything that happened lately: past numbers, and guesses by anyone. */
export default function ActivityPage() {
  const { query } = useRoute();
  const tab: Tab = query.get("show") === "bets" ? "bets" : "results";
  const [mode, setMode] = React.useState<ModeId | "all">("all");
  const [show, setShow] = React.useState<Show>("all");
  const { slots, loaded } = useRounds();
  const feed = useFeed();
  const [n, setN] = React.useState(40);
  const list = React.useMemo(() => feed.bets.filter((b) => (mode === "all" || b.mode === mode) && (show === "all" || (show === "won" ? b.win : !b.settled))), [feed.bets, mode, show]);
  const oldest = feed.bets.at(-1);
  const all = !oldest || oldest.number <= 1;

  return (
    <main className="g-main" id="main">
      <div className="g-wrap">
        <div className="g-page-head">
          <h1>Everybody's guesses</h1>
          <p className="g-lead">Every number that came up and every guess, read from the contract.{feed.total ? ` ${count(feed.total, "guess")} so far.` : ""}</p>
        </div>
        <div className="g-filters">
          <Tabs label="Show" items={[{ id: "results", label: "Numbers" }, { id: "bets", label: "Guesses" }]} value={tab} onChange={(t) => navigate(t === "bets" ? "/activity?show=bets" : "/activity", { replace: true })} />
          <div className="g-filters-r">
            {tab === "bets" && (
              <select className="g-select" aria-label="Which guesses" value={show} onChange={(e) => setShow(e.target.value as Show)}>
                <option value="all">All guesses</option><option value="won">Right ones</option><option value="open">Still waiting</option>
              </select>
            )}
            <select className="g-select" aria-label="Game" value={mode} onChange={(e) => setMode(e.target.value as ModeId | "all")}>
              <option value="all">All games</option>
              {MARKETS.filter((m) => tab === "bets" || m.id !== "perfectblock").map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
          </div>
        </div>
        {tab === "results" ? (
          <><ResultsTable slots={slots} loaded={loaded} limit={24} only={mode} /><p className="g-small g-muted g-after">The last 70 minutes or so. Open a row to check it yourself.</p></>
        ) : (
          <>
            <BetList wide bets={feed.loaded ? list : null} error={feed.error} limit={n} empty={
              feed.total === 0 ? <Empty title="Nobody has guessed yet" action={<Link className="g-btn" to="/">Play</Link>}>The next guess shows up here within seconds.</Empty>
                : <Empty title="Nothing like that among the newest guesses" action={<button className="g-btn soft" onClick={() => { setMode("all"); setShow("all"); }}>Show all</button>}>{all ? "These are all there are." : `The last ${num(feed.bets.length)} were searched. You can load older ones below.`}</Empty>
            } />
            {oldest && (
              <div className="g-after g-row">
                {list.length > n ? <button className="g-btn soft" onClick={() => setN(n + 60)}>Show more</button>
                  : <button className="g-btn soft" disabled={feed.searching || all} onClick={() => { setN(n + 100); void loadOlder(); }}>{feed.searching ? "Loading" : all ? "These are all" : feed.error ? "Try again" : "Load older ones"}</button>}
                {!all && <span className="g-small g-muted">Read back to {whenOf(oldest.placedAt)}</span>}
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}

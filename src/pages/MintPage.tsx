import React from "react";
import { useWatchAsset } from "wagmi";
import * as m from "framer-motion/m";
import { Check } from "lucide-react";
import { useSession } from "../lib/session";
import { useTotals } from "../lib/coins";
import { FREE_MINT, GBETS } from "../lib/contracts";
import { EXPLORER_URL, FAUCETS } from "../lib/config";
import { GBP_PER_BET, fmt, fmtEth } from "../lib/payout";
import { count, num, shortAddr } from "../lib/markets";
import { whenOf } from "../lib/clock";
import { Link, useRoute } from "../lib/router";
import { Progress, useMint } from "../components/Mint";
import Roof, { SmallTile, narrow } from "../components/Roof";
import { toast } from "../ui/Toasts";
import Roll from "../ui/Roll";
import Tick from "../ui/Tick";

/** The free coins of every wallet, in three steps. */
export default function MintPage() {
  const totals = useTotals();
  const { addr, purse, connect } = useSession();
  const mint = useMint();
  const { state, need, eth, phase, switched, msg, run, justMinted } = mint;
  const { hash } = useRoute();
  React.useEffect(() => { if (hash === "#eth") document.getElementById("eth")?.scrollIntoView({ block: "center" }); }, [hash]);
  const done = state === "done";
  const have = purse?.mintedAt ? Math.floor(purse.gbets) : FREE_MINT;
  // the first step that isn't done yet is the one to do
  const at = done ? 4 : !addr ? 1 : eth == null || state === "loading" ? 0 : eth < need ? 2 : 3;

  return (
    <main className="g-main g-top-roof g-mint" id="main">
      <Roof show={{ kind: "text", text: fmt(done ? have : FREE_MINT), short: narrow(done ? have : FREE_MINT), tone: "hot", wave: justMinted }} from={justMinted ? { x: 0.5, y: 0.5, slow: 11 } : null} label={done ? `You have ${fmt(have)} coins` : `${fmt(FREE_MINT)} free coins`} />
      <div className="g-wrap">
        {done ? (
          <section className="g-lone">
            <h1>{justMinted ? `${fmt(FREE_MINT)} coins are yours` : "You have your coins"}</h1>
            <p className="g-lead">{purse?.mintedAt ? <>You hold <b className="g-n"><Roll value={fmt(purse.gbets)} /></b> now. Every guess costs 1.</> : "They show up in your wallet in a moment. Every guess costs 1."}</p>
            <div className="g-row"><Tick size={64} still={!justMinted} /><Link className="g-btn xl ac" to="/">Play now</Link><ShowInWallet /></div>
          </section>
        ) : (
          <div className="g-mint-top">
            <div>
              <h1>{fmt(FREE_MINT)} free coins</h1>
              <p className="g-lead">You play with coins here. Every wallet gets {fmt(FREE_MINT)}, once. They cost nothing, and they aren't money: nobody can buy or sell them.</p>
            </div>
            <ol className="g-do-steps">
              <Step n={1} at={at} title="Connect a wallet" note={addr ? shortAddr(addr) : "MetaMask, Rabby or any other. It's free too."}>
                {at === 1 && <button className="g-btn xl" onClick={connect}>Connect wallet</button>}
              </Step>
              <Step n={2} at={at} id="eth" title={`Have ${need} test ETH`} note={eth != null && eth >= need ? `You have ${fmtEth(eth)}` : at === 2 ? `You have ${fmtEth(eth ?? 0)}. Get some here, it's free and has no value. This page notices when it arrives.` : "It's free, it has no value, and it stays in your wallet. It pays the tiny network fees."}>
                {at < 3 && <Faucets soft={at !== 2} />}
              </Step>
              <Step n={3} at={at} title="Take your coins" note="You confirm once in your wallet. That's all.">
                {at === 3 && (phase !== "idle" ? <Progress phase={phase} switched={switched} /> : <button className="g-btn xl ac" onClick={run}>Get {fmt(FREE_MINT)} coins</button>)}
                <div aria-live="polite">{msg && <p className="g-note warn">{msg}</p>}</div>
              </Step>
            </ol>
          </div>
        )}

        <div className="g-mint-more">
          <section>
            <h2>What are they for?</h2>
            <ul className="g-does">
              <li><b>Guess with them.</b> 1 coin a time. Right on a 2-way question brings 2, the exact number of 100 brings 100.</li>
              <li><b>Earn points.</b> Every guess gives {GBP_PER_BET} points, right or wrong. They decide your <Link className="g-text-link" to="/leaderboard">rank</Link>.</li>
              <li><b>They stay with you.</b> Coins can't be sent or sold. In your wallet they are called GBETS, and the points GBP.</li>
            </ul>
          </section>
          {done ? (
            <section id="eth">
              <h2>Need test ETH?</h2>
              <p className="g-muted">It pays the network's fees, and you play PvP with it. {eth != null && `You have ${fmtEth(eth)}. `}It's free and has no value:</p>
              <Faucets soft />
            </section>
          ) : (
            <section>
              <h2>Why {need} test ETH?</h2>
              <p className="g-muted">So that nobody takes the free coins a thousand times with a thousand empty wallets. Nothing is taken from you: the test ETH only has to be there.</p>
            </section>
          )}
          {totals && (
            <section>
              <h2>{totals.minters ? `${count(totals.minters, "wallet")} ${totals.minters === 1 ? "has" : "have"} them` : "Be the first"}</h2>
              <p className="g-muted">{num(totals.bets)} {totals.bets === 1 ? "guess" : "guesses"} so far.</p>
              <ul className="g-mints">
                {totals.latest.slice(0, 5).map((x) => (
                  <m.li key={x.wallet} layout="position" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.24 }}>
                    <a className="g-n" href={`${EXPLORER_URL}/address/${x.wallet}`} target="_blank" rel="noreferrer">{x.wallet === addr ? "You" : shortAddr(x.wallet)}</a>
                    <span className="g-muted">{whenOf(x.at)}</span>
                  </m.li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </main>
  );
}

/** Where test ETH comes from. */
const Faucets = ({ soft }: { soft: boolean }) => (
  <>
    <div className="g-row g-taps">{FAUCETS.map((f) => <a key={f.name} className={`g-btn${soft ? " soft" : ""}`} href={f.url} target="_blank" rel="noreferrer">{f.name}<em className="g-n">{f.gives} ETH a day</em></a>)}</div>
    <p className="g-small g-muted">{FAUCETS.filter((f) => f.note).map((f) => `${f.name}: ${f.note}`).join(". ")}</p>
  </>
);

function Step({ n, at, id, title, note, children }: { n: number; at: number; id?: string; title: string; note: React.ReactNode; children?: React.ReactNode }) {
  const done = at > n;
  return (
    <li id={id} className={done ? "done" : at === n ? "now" : ""}>
      <span className="no"><SmallTile /><b>{done ? <Check size={20} strokeWidth={3} /> : n}</b>{done && <span className="g-sr">Done</span>}</span>
      <div><h2>{title}</h2><p>{note}</p>{children}</div>
    </li>
  );
}

function ShowInWallet() {
  const { watchAssetAsync, isPending } = useWatchAsset();
  const show = async () => {
    try { await watchAssetAsync({ type: "ERC20", options: { address: GBETS, symbol: "GBETS", decimals: 18 } }); }
    catch (e) {
      if (/reject|denied/i.test(String((e as Error)?.message))) return;
      await navigator.clipboard?.writeText(GBETS).catch(() => {});
      toast({ tone: "info", title: "Your wallet can't do that by itself", body: "The address of GBETS is copied. Add it in your wallet as a custom token on GIWA Sepolia." });
    }
  };
  return <button className="g-btn xl soft" disabled={isPending} onClick={show}>Show them in my wallet</button>;
}

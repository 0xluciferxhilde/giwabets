import { GITHUB_URL, X_URL } from "../lib/config";
import { Link } from "../lib/router";
import { useHead, useLatest, useStalled } from "../lib/blocks";
import { num } from "../lib/markets";
import { openOverlay } from "../lib/ui";
import { useTheme } from "../lib/theme";
import Logo from "./Logo";
import { TILE } from "./GameIcon";

export default function Footer() {
  const { theme, toggle } = useTheme();
  return (
    <footer className="g-foot">
      <div className="g-wrap">
        <div className="who">
          <Logo size={44} />
          <div>
            <p>GiwaBets is a free game on the GIWA Sepolia testnet. Coins and points can't be bought, sold or cashed in. PvP is played with test ETH, which has no value.</p>
            <p>GiwaBets is a project of its own and isn't run by GIWA.</p>
            <NewestBlock />
          </div>
        </div>
        <nav aria-label="Play">
          <Link to="/">Games</Link>
          <Link to="/rounds">All open rounds</Link>
          <Link to="/pvp">PvP</Link>
          <Link to="/mint">Free coins</Link>
          <Link to="/activity">Everybody's guesses</Link>
        </nav>
        <nav aria-label="Help">
          <Link to="/docs">How it works</Link>
          <Link to="/about">How PvP works</Link>
          <Link to="/docs#fairness">What is enforced</Link>
          <Link to="/docs#contracts">Contracts</Link>
          <Link to="/mint#eth">Test ETH faucets</Link>
        </nav>
        <nav aria-label="Elsewhere">
          <a href={X_URL} target="_blank" rel="noreferrer">X</a>
          <a href={GITHUB_URL} target="_blank" rel="noreferrer">GitHub</a>
          <button onClick={() => openOverlay({ kind: "search" })}>Look up a block</button>
          <button onClick={toggle}>{theme === "dark" ? "Light" : "Dark"} colours</button>
        </nav>
      </div>
    </footer>
  );
}

/** The newest block of GIWA, ticking over once a second. */
function NewestBlock() {
  const head = useHead(), b = useLatest(), stalled = useStalled();
  if (stalled) return <p className="g-block off"><svg viewBox="0 1 88 64" aria-hidden="true"><path d={TILE} /></svg>GIWA isn't answering right now. This page keeps trying.</p>;
  return <button className="g-block" disabled={!b} onClick={() => b && openOverlay({ kind: "block", n: b.number })}><svg key={head} viewBox="0 1 88 64" aria-hidden="true"><path d={TILE} /></svg>{head == null ? "Reading GIWA's newest block" : <>GIWA block <b className="g-n">{num(head)}</b></>}</button>;
}

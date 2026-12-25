import React from "react";
import { useAccount, useSwitchChain } from "wagmi";
import * as m from "framer-motion/m";
import { Dices, Moon, Sun, Swords, Trophy, WalletCards } from "lucide-react";
import { CHAIN_ID, CHAIN_NAME } from "../lib/config";
import { Link, useRoute, type Page } from "../lib/router";
import { useSession } from "../lib/session";
import { useTheme } from "../lib/theme";
import Logo from "./Logo";
import WalletMenu from "./WalletMenu";
import { usePvpPulse } from "./pvp/Nudge";

type Icon = React.ComponentType<{ size?: number; strokeWidth?: number }>;
const NAV: Array<[Page, string, string, Icon]> = [["home", "/", "Games", Dices], ["pvp", "/pvp", "PvP", Swords], ["portfolio", "/portfolio", "My bets", WalletCards], ["leaderboard", "/leaderboard", "Ranks", Trophy]];
/** which of the four a page belongs to */
const partOf = (page: Page): Page => (page === "market" || page === "rounds" ? "home" : page === "about" ? "pvp" : page === "activity" ? "leaderboard" : page);

export function useOpenBets() {
  const { bets } = useSession();
  return bets.filter((b) => !b.settled && !b.overdue).length;
}

/** Lit while somebody is in a PvP round: a good moment to join. */
function PvpDot() {
  const pulse = usePvpPulse();
  return pulse === "quiet" ? null : <i className={`g-dot ${pulse}`}><span className="g-sr">, {pulse === "waiting" ? "somebody waits for an opponent" : "a round is running"}</span></i>;
}

export default function Header() {
  const { page } = useRoute();
  const open = useOpenBets();
  const { theme, toggle } = useTheme();
  const on = partOf(page);
  const next = theme === "dark" ? "light" : "dark";
  return (
    <>
      <a className="g-skip" href="#main">Skip to content</a>
      <header className="g-top">
        <div className="g-wrap g-top-in">
          <Link to="/" className="g-logo" aria-label="GiwaBets home"><Logo /><span>GiwaBets</span></Link>
          <nav className="g-nav" aria-label="Main">
            {NAV.map(([p, to, label]) => (
              <Link key={p} to={to} aria-current={on === p ? "page" : undefined}>
                {label}
                {p === "portfolio" && open > 0 && <em className="g-n">{open}</em>}
                {p === "pvp" && <PvpDot />}
                {on === p && <m.i layoutId="nav" className="ink" transition={{ duration: 0.26, ease: [0.2, 0.8, 0.2, 1] }} />}
              </Link>
            ))}
          </nav>
          <div className="g-top-r">
            <button className="g-icon g-theme" onClick={toggle} aria-label={`Switch to ${next} theme`} data-tip={`Switch to ${next} theme`}>{theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}</button>
            <WalletMenu />
          </div>
        </div>
      </header>
      <NetworkBanner />
    </>
  );
}

/** Connected on another chain: say so on every page, with the fix one tap away. */
function NetworkBanner() {
  const { isConnected, chainId } = useAccount();
  const { switchChain, isPending, error } = useSwitchChain();
  if (!isConnected || chainId === CHAIN_ID) return null;
  return (
    <div className="g-netwarn" role="alert">
      <div className="g-wrap">
        <span>
          Your wallet is on a different network. GiwaBets is on {CHAIN_NAME}.
          {error && " The switch didn't go through. Change the network in your wallet."}
        </span>
        <button className="g-btn sm" disabled={isPending} onClick={() => switchChain({ chainId: CHAIN_ID })}>
          {isPending ? "Check your wallet" : `Switch to ${CHAIN_NAME}`}
        </button>
      </div>
    </div>
  );
}

/** Phone navigation, within thumb reach. */
export function MobileNav() {
  const { page } = useRoute();
  const open = useOpenBets();
  const on = partOf(page);
  return (
    <nav className="g-dock-nav" aria-label="Main">
      {NAV.map(([p, to, label, Icon]) => (
        <Link key={p} to={to} aria-current={on === p ? "page" : undefined}>
          {on === p && <m.i layoutId="dock" className="ink" transition={{ duration: 0.24, ease: [0.2, 0.8, 0.2, 1] }} />}
          <Icon size={21} strokeWidth={on === p ? 2.3 : 1.9} /><span>{label}</span>
          {p === "portfolio" && open > 0 && <em className="g-n">{open}</em>}
          {p === "pvp" && <PvpDot />}
        </Link>
      ))}
    </nav>
  );
}

import React from "react";
import { useAccount, useDisconnect } from "wagmi";
import Jazzicon, { jsNumberForAddress } from "react-jazzicon";
import { Copy, ExternalLink, LogOut, WalletCards, Check, Trophy } from "lucide-react";
import { EXPLORER_URL } from "../lib/config";
import { FREE_MINT } from "../lib/contracts";
import { fmt, fmtEth } from "../lib/payout";
import { useSession } from "../lib/session";
import { Link } from "../lib/router";
import { shortAddr } from "../lib/markets";
import Menu from "../ui/Menu";
import Roll from "../ui/Roll";
import { Skel } from "./bits";

/** Connect button, or the wallet's coins with its menu. A wallet without coins sees the way to them first. */
export default function WalletMenu() {
  const { address, isConnected } = useAccount();
  const { connect, purse } = useSession();
  if (!isConnected || !address) return <button className="g-btn g-connect" onClick={connect}><span className="l">Connect wallet</span><span className="s">Connect</span></button>;
  return (
    <>
    {purse && !purse.mintedAt && <Link className="g-btn ac g-get" to="/mint"><span className="l">Get free coins</span><span className="s">Free coins</span></Link>}
    <Menu label={`Wallet ${shortAddr(address)}`} className="g-wallet" trigger={() => (
      <>
        <Jazzicon diameter={20} seed={jsNumberForAddress(address)} />
        {!purse ? <Skel w={62} /> : <b className="g-n"><Roll value={fmt(purse.gbets)} /><em> coins</em></b>}
      </>
    )}>
      {(close) => <Panel address={address} close={close} />}
    </Menu>
    </>
  );
}

function Panel({ address, close }: { address: string; close: () => void }) {
  const { disconnect } = useDisconnect();
  const { purse } = useSession();
  const [copied, setCopied] = React.useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(address); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard blocked */ }
  };
  return (
    <div className="g-wallet-menu">
      <p className="bal g-n">{!purse ? <Skel w={90} /> : fmt(purse.gbets)} <span>coins</span></p>
      <button className="addr g-n" onClick={copy}>{shortAddr(address)}{copied ? <Check size={14} /> : <Copy size={14} />}<span className="g-sr" aria-live="polite">{copied ? "Copied" : "Copy address"}</span></button>
      {purse && !purse.mintedAt && <p className="mint" onClick={close}><Link className="g-btn wide" to="/mint">Get {fmt(FREE_MINT)} free coins</Link></p>}
      <dl className="g-lines">
        <div><dt>Points</dt><dd className="g-n">{purse ? fmt(purse.gbp) : <Skel w={60} />}</dd></div>
        <div><dt>Test ETH, for fees and PvP</dt><dd className="g-n">{purse ? fmtEth(purse.eth) : <Skel w={48} />}</dd></div>
      </dl>
      <ul onClick={close}>
        <li><Link to="/portfolio"><WalletCards size={17} />My bets</Link></li>
        <li><Link to="/leaderboard"><Trophy size={17} />Ranks</Link></li>
        <li><a href={`${EXPLORER_URL}/address/${address}`} target="_blank" rel="noreferrer"><ExternalLink size={17} />View on explorer</a></li>
        <li><button onClick={() => disconnect()}><LogOut size={17} />Disconnect</button></li>
      </ul>
    </div>
  );
}

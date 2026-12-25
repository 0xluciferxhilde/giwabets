/** session.tsx — the connected wallet, what it holds and its bets, read once and shared with every page. */
import React from "react";
import { useAccount } from "wagmi";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { refreshFeed, rememberTx, useWalletBets, type Bet, type History } from "./bets";
import { refreshTotals, usePurse, type Purse } from "./coins";
import { refreshRounds } from "./rounds";
import type { ModeId } from "./modes";

type Session = {
  addr: string | null;
  /** a wallet that was connected last time is being connected again */
  waking: boolean;
  /** null until it is read */
  purse: Purse | null;
  bets: Bet[];
  history: History;
  /** read everything a new bet changes */
  afterBet: (round: number, mode: ModeId, hash: string) => void;
  afterMint: () => void;
  /** read the wallet's balances again */
  refetchPurse: () => void;
  /** read this wallet's bets again */
  refetchBets: () => void;
  /** opens the wallet list */
  connect: () => void;
};

/** wagmi remembers the last wallet; without one there is nothing to wait for */
const knownWallet = () => { try { return !!localStorage.getItem("wagmi.recentConnectorId"); } catch { return false; } };

const Ctx = React.createContext<Session | null>(null);
export const useSession = () => React.useContext(Ctx)!;

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const { address, isConnected, status } = useAccount();
  const waking = status === "reconnecting" && knownWallet();
  const { openConnectModal } = useConnectModal();
  const addr = isConnected && address ? address.toLowerCase() : null;
  const { bets, refetch, history } = useWalletBets(addr);
  const { purse, refetch: refetchPurse } = usePurse(addr);

  // a bet that settles changes the balance too
  const over = bets.filter((b) => b.settled).length;
  React.useEffect(() => { if (over) refetchPurse(); }, [over, refetchPurse]);

  const afterBet = React.useCallback((round: number, mode: ModeId, hash: string) => {
    if (addr) rememberTx(round, mode, addr, hash);
    refetch(); refetchPurse(); refreshRounds(); refreshFeed();
  }, [addr, refetch, refetchPurse]);
  const afterMint = React.useCallback(() => { refetchPurse(); refreshTotals(); }, [refetchPurse]);
  const connect = React.useCallback(() => openConnectModal?.(), [openConnectModal]);

  const value = React.useMemo(() => ({ addr, waking, purse, bets, history, afterBet, afterMint, refetchPurse, refetchBets: refetch, connect }), [addr, waking, purse, bets, history, afterBet, afterMint, refetchPurse, refetch, connect]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

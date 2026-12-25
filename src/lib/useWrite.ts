/** useWrite.ts — sends one transaction, and refuses to send it on any chain but GIWA Sepolia. */
import React from "react";
import { useAccount, usePublicClient, useSwitchChain, useWriteContract } from "wagmi";
import { BaseError, ContractFunctionRevertedError, UserRejectedRequestError, decodeEventLog, type Log } from "viem";
import { CHAIN_ID } from "./config";
import { COIN_ABI, GAMES, GAMES_ABI, GBETS, GBP, PVP, PVP_ABI, encodePick, gameId } from "./contracts";
import type { ModeId } from "./modes";
import { toWei } from "./pvp";

export type Phase = "idle" | "switching" | "wallet" | "mining";
export type Sent = { ok: true; hash: `0x${string}`; logs: Log[] } | { ok: false; message: string };

/** `nothing` ends a sentence about what did not happen, e.g. "No bet was placed." */
type Words = { nothing: string; pending: string; reasons: Record<string, string>; /** the wallet holds too little ETH */ poor?: string };

const BET: Words = {
  nothing: "No coin was taken.",
  pending: "Your guess was sent but isn't confirmed yet. Look at My bets before trying again.",
  reasons: {
    "round locked": "This round has just closed. Try again for the next number.",
    "round not found": "This round isn't on the chain yet. Try again in a few seconds.",
    "invalid pick": "The contract doesn't accept that answer.",
    "already bet on this": "You're already in for this number. Play the next one.",
    "not enough GBETS": "You don't have a coin left for this.",
  },
};
const MINT: Words = {
  nothing: "No coins were sent.",
  pending: "It was sent but isn't confirmed yet. Your coins show up here by themselves.",
  reasons: {
    "already minted": "This wallet already got its free coins. Each wallet gets them once.",
    "not enough ETH": "This wallet doesn't hold enough test ETH on GIWA Sepolia yet.",
    "wallets only": "Smart contract wallets can't get the coins. Use an ordinary wallet such as MetaMask.",
  },
};

const PVP_BET: Words = {
  nothing: "No bet was placed.",
  pending: "Your bet was sent but isn't confirmed yet. Wait until it shows up in the round before trying again.",
  poor: "This wallet doesn't hold that much test ETH.",
  reasons: {
    "round closed": "That round has just closed, so nothing was sent. Your tiles are still picked: bet again for the next round.",
    "paused": "PvP doesn't take bets right now. Nothing was sent.",
    "less than the minimum": "That is less than the smallest bet per tile.",
  },
};
const PVP_OTHER: Words = {
  nothing: "Nothing changed.",
  pending: "It was sent but isn't confirmed yet. This page updates by itself.",
  poor: "This wallet doesn't hold enough test ETH for that.",
  reasons: {
    "somebody else is in": "Somebody has just joined, so the round is running and your bet stays in.",
    "you have no bet in it": "This bet is already back in your wallet.",
    "already over": "It has just been drawn. The payouts are in the same transaction.",
    "not closed yet": "The network needs another second to close this round. Try again.",
    "nothing to return": "This round is already over.",
    "too late, it goes back": "This round is too old to be drawn. Everybody gets their bets back instead.",
    "no box yet": "There is no box to open yet.",
    "no more boxes today": "You have opened 3 boxes today. The next ones can be opened after 00:00 UTC.",
    "wait for the round to end": "The round that earns this box isn't over yet.",
    "not allowed": "Boxes can't be opened yet: PvP doesn't have permission to give out points.",
    "not owner": "Only the wallet that owns the contract can do this.",
  },
};

function explain(e: unknown, w: Words): string {
  if (e instanceof BaseError) {
    if (e.walk((x) => x instanceof UserRejectedRequestError)) return `You cancelled it in your wallet. ${w.nothing}`;
    if (/Chain/.test(e.name)) return "Your wallet couldn't switch networks, so nothing was sent. Choose GIWA Sepolia in your wallet and try again.";
    const revert = e.walk((x) => x instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null;
    if (revert?.reason) return w.reasons[revert.reason] ?? `The contract refused it: ${revert.reason}.`;
    if (/insufficient funds|exceeds the balance/i.test(e.message)) return w.poor ?? "There isn't enough test ETH in this wallet for the gas fee.";
    return e.shortMessage;
  }
  const m = (e as Error | null)?.message ?? "";
  return /reject|denied/i.test(m) ? `You cancelled it in your wallet. ${w.nothing}` : m || `It didn't go through. ${w.nothing} Try again.`;
}

export function useWrite() {
  const { address, chainId } = useAccount();
  const client = usePublicClient({ chainId: CHAIN_ID });
  const { switchChainAsync } = useSwitchChain();
  const { writeContractAsync } = useWriteContract();
  const [phase, setPhase] = React.useState<Phase>("idle");

  const send = React.useCallback(async (call: object, words: Words): Promise<Sent> => {
    if (!address || !client) return { ok: false, message: "Connect your wallet first." };
    let hash: `0x${string}` | undefined;
    try {
      if (chainId !== CHAIN_ID) {
        setPhase("switching");
        await switchChainAsync({ chainId: CHAIN_ID });
      }
      setPhase("wallet");
      // dry run on GIWA first, so a closed round or an empty balance shows up before the wallet opens
      await client.simulateContract({ ...call, account: address } as any);
      // chainId makes wagmi check the wallet's network again right before sending
      hash = await writeContractAsync({ ...call, chainId: CHAIN_ID } as any);
      setPhase("mining");
      const receipt = await client.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") return { ok: false, message: `The transaction failed on the chain. ${words.nothing} You only paid gas.` };
      return { ok: true, hash, logs: receipt.logs };
    } catch (e) {
      // sent but not confirmed yet: never say that nothing happened, it could be done twice
      return { ok: false, message: hash ? words.pending : explain(e, words) };
    } finally { setPhase("idle"); }
  }, [address, chainId, client, switchChainAsync, writeContractAsync]);

  const bet = React.useCallback((mode: ModeId, round: number, pick: string) =>
    send({ address: GAMES, abi: GAMES_ABI, functionName: "bet", args: [BigInt(round), BigInt(gameId(mode)), encodePick(mode, pick)] }, BET), [send]);
  const mint = React.useCallback(() => send({ address: GBETS, abi: COIN_ABI, functionName: "mint", args: [] }, MINT), [send]);

  /** PvP: `each` gwei on every tile */
  const pvpBet = React.useCallback((round: number, tiles: number[], each: number) =>
    send({ address: PVP, abi: PVP_ABI, functionName: "bet", args: [BigInt(round), BigInt(tiles.reduce((bits, t) => bits + 2 ** (t - 1), 0))], value: toWei(each) * BigInt(tiles.length) }, PVP_BET), [send]);
  const pvpDo = React.useCallback((functionName: "takeBack" | "draw" | "pay" | "giveBack" | "openBox" | "claim" | "setPaused" | "setRules" | "takeFees", ...args: unknown[]) =>
    send({ address: PVP, abi: PVP_ABI, functionName, args }, PVP_OTHER), [send]);
  /** adds `gwei` to the Bonanza pot */
  const fillPot = React.useCallback((gwei: number) => send({ address: PVP, abi: PVP_ABI, functionName: "fillPot", args: [], value: toWei(gwei) }, PVP_OTHER), [send]);
  /** for the owner: PvP may give out GBP in Mystery Boxes */
  const allowBoxes = React.useCallback(() => send({ address: GBP, abi: COIN_ABI, functionName: "setAllowed", args: [PVP, true] }, PVP_OTHER), [send]);
  return { bet, mint, pvpBet, pvpDo, fillPot, allowBoxes, phase, needsSwitch: chainId !== CHAIN_ID };
}

/** What was in a Mystery Box, from the transaction that opened it. */
export function boxIn(logs: Log[]): { number: number; rarity: number; points: number } | null {
  for (const l of logs) {
    try {
      const d = decodeEventLog({ abi: PVP_ABI, data: l.data, topics: l.topics });
      if (d.eventName === "BoxOpened") return { number: Number(d.args.number), rarity: Number(d.args.rarity), points: Number(d.args.points) };
    } catch { /* another contract's event */ }
  }
  return null;
}

import { usePublicClient } from "wagmi";
import type { WalletBet, BetHistory } from "../lib/chain";
import { BLOCK_MS } from "../lib/config";
import React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Check, Search, ExternalLink } from "lucide-react";
import { MODES, MODE_MAP, signals as deriveSignals } from "../lib/modes";
import { EXPLORER } from "../lib/wagmi";
import type { LiveBet } from "./YourBets";
import Coin from "./Coin";

type EndedBet = {
  roundId: number;
  roundKey: number;
  unsettled?: boolean;
  block: number;
  mode: string;
  pick: string;
  stake: number;
  win: boolean;
  payout: number;
  settledAt: number;
  payoutTx?: string | null;
  refund?: boolean;
};

function betKind(b: { win: boolean; payout: number; refund?: boolean }): "win" | "refund" | "loss" {
  if (b.win) return "win";
  if (b.refund === true || (b.payout > 0 && !b.win)) return "refund";
  return "loss";
}

type LiveGroup = {
  roundId: number;
  estBlock: number | null;
  isLocked: boolean;
  overdue: boolean;
  bets: LiveBet[];
};
type EndedGroup = {
  key: number;       // shared round key (all modes of one round share it)
  block: number;     // newest settled target block in the round (0 = none yet)
  bets: EndedBet[];
  settledBets: EndedBet[];
  allUnsettled: boolean;
  totalStake: number;
  totalPayout: number;
  net: number;
};

/** every bet of one mode inside one round (a wallet can bet the same mode more than once) */
function byMode<T extends { mode: string }>(bets: T[]): Record<string, T[]> {
  const out: Record<string, T[]> = {};
  for (const b of bets) (out[b.mode] ||= []).push(b);
  return out;
}



const wrap: React.CSSProperties = {
  position: "fixed", inset: 0, zIndex: 100, display: "grid", placeItems: "center",
  background: "rgba(0,0,0,.55)", backdropFilter: "blur(6px)", padding: 16,
};
const panel: React.CSSProperties = {
  background: "var(--nb-page)", color: "var(--nb-ink)", borderRadius: 18, border: "4px solid var(--nb-border)",
  boxShadow: "10px 10px 0 0 var(--nb-shadow-2)",
  width: "min(980px,100%)", maxHeight: "92vh", overflow: "auto",
  padding: "28px 26px", fontFamily: "var(--display)",
  backgroundImage: "linear-gradient(var(--nb-grid-soft) 1px,transparent 1px),linear-gradient(90deg,var(--nb-grid-soft) 1px,transparent 1px)",
  backgroundSize: "22px 22px",
};
const titleBox: React.CSSProperties = {
  display: "inline-block", background: "var(--nb-surface)", border: "4px solid var(--nb-border)",
  borderRadius: 14, padding: "14px 28px",
  boxShadow: "8px 8px 0 0 var(--nb-shadow-2)", fontWeight: 900,
  fontSize: "clamp(28px,4vw,42px)", letterSpacing: "-.02em", color: "var(--nb-title-ink)",
};
const toggleWrap: React.CSSProperties = {
  display: "flex", alignItems: "center", justifyContent: "center", gap: 14, margin: "22px 0 26px",
};
const toggleBtn = (on: boolean): React.CSSProperties => ({
  fontWeight: on ? 900 : 600, color: on ? "var(--nb-ink-strong)" : "var(--nb-muted)", cursor: "pointer",
  background: "none", border: 0, fontSize: 15, fontFamily: "inherit",
});
const toggleTrack: React.CSSProperties = {
  width: 64, height: 32, background: "var(--nb-chip)", borderRadius: 999,
  border: "2px solid var(--nb-border)", boxShadow: "2px 2px 0 0 var(--nb-shadow-2)",
  padding: 3, cursor: "pointer", display: "flex", alignItems: "center",
};
const cardGrid: React.CSSProperties = {
  display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(260px,1fr))", gap: 18,
};
const card = (highlight?: boolean): React.CSSProperties => ({
  position: "relative", background: "var(--nb-surface)", border: "4px solid var(--nb-border)", borderRadius: 14,
  padding: "22px 18px 18px",
  boxShadow: highlight ? "10px 10px 0 0 #f97316" : "6px 6px 0 0 var(--nb-shadow-2)",
});
const blockTitle: React.CSSProperties = {
  fontFamily: "'JetBrains Mono',monospace", fontWeight: 800, fontSize: 22, letterSpacing: "-.01em",
};
const priceBadge = (kind: "win" | "loss" | "refund" | "live" | "pending"): React.CSSProperties => ({
  position: "absolute", top: -18, right: -10, width: 78, height: 78, borderRadius: "50%",
  background: kind === "win" || kind === "live" ? "#22c55e" : kind === "refund" ? "#f59e0b" : kind === "pending" ? "#64748b" : "#ef4444",
  color: "#fff", border: "3px solid var(--nb-border)",
  boxShadow: "3px 3px 0 0 var(--nb-shadow-2)",
  display: "grid", placeItems: "center", textAlign: "center", lineHeight: 1, fontWeight: 900,
  fontFamily: "'JetBrains Mono',monospace",
});
const modeRow = (active: boolean): React.CSSProperties => ({
  display: "flex", alignItems: "center", gap: 8, width: "100%",
  border: "2px solid var(--nb-border)", borderRadius: 10, padding: "9px 11px", marginTop: 8,
  background: active ? "#3b82f6" : "var(--nb-surface)", color: active ? "#fff" : "var(--nb-ink)",
  boxShadow: "2px 2px 0 0 var(--nb-shadow-2)", cursor: "pointer", fontWeight: 700, fontSize: 13,
  fontFamily: "inherit",
});
const checkBox = (active: boolean): React.CSSProperties => ({
  width: 20, height: 20, borderRadius: 5, display: "grid", placeItems: "center",
  border: "2px solid var(--nb-border)", background: active ? "#fff" : "var(--nb-chip)", color: "#000",
});

function ScopeAnim() {
  return (
    <div style={{ position: "relative", height: 48, overflow: "hidden", marginTop: 8 }}>
      <motion.div
        animate={{ x: ["-10%", "110%"] }}
        transition={{ duration: 2.2, repeat: Infinity, ease: "linear" }}
        style={{ position: "absolute", top: 6 }}
      >
        <Search size={34} strokeWidth={3} />
      </motion.div>
      <div style={{
        position: "absolute", bottom: 6, left: 0, right: 0, height: 6, borderRadius: 6,
        background: "repeating-linear-gradient(90deg,var(--nb-ink) 0 8px,transparent 8px 16px)", opacity: .4,
      }} />
    </div>
  );
}

export default function YourBetsModal({
  bets, history, rounds, head, onClose,
}: {
  bets: WalletBet[];
  history: BetHistory;
  rounds: Array<{ id: number; lockAt: number; settleAt: number }>;
  head: number | null;
  onClose: () => void;
}) {
  const [tab, setTab] = React.useState<"live" | "ended">("live");
  const [endedPage, setEndedPage] = React.useState(1);
  const ENDED_PER_PAGE = 20;
  const [detail, setDetail] = React.useState<{ blockKey: string; mode: string } | null>(null);
  const [verifyCache, setVerifyCache] = React.useState<Record<number, any>>({});
  const client = usePublicClient();

  // one on-chain read (App's useWalletBets) feeds both tabs; `settled` decides where a bet renders
  const chainBets = bets;

  const liveBets: LiveBet[] = React.useMemo(
    () =>
      chainBets
        .filter((b) => !b.settled && !b.overdue) // past its settle time and still unsettled: no longer live
        .map((b) => ({
          roundId: b.roundKey,
          mode: b.mode,
          pick: b.pick,
          stake: b.stake,
          placedAt: b.lockAt,
        })),
    [chainBets],
  );

  const ended: EndedBet[] = React.useMemo(
    () =>
      chainBets
        .filter((b) => b.settled || b.overdue)
        .map((b) => ({
          roundId: b.roundId,
          roundKey: b.roundKey || -b.roundId,
          unsettled: !b.settled,
          block: b.settled ? b.targetBlock : 0,
          mode: b.mode,
          pick: b.pick,
          stake: b.stake,
          win: b.win,
          refund: b.refund,
          payout: b.payout,
          settledAt: b.settledAt,
        })),
    [chainBets],
  );


  const fetchVerify = async (block: number) => {
    if (verifyCache[block] || !client) return;
    try {
      const b = await client.getBlock({ blockNumber: BigInt(block) });
      const info = {
        number: Number(b.number),
        hash: b.hash as string,
        txCount: b.transactions.length,
        gasUsed: String(b.gasUsed),
      };
      setVerifyCache((p) => ({ ...p, [block]: { block: info, signals: deriveSignals(info) } }));
    } catch { /* */ }
  };


  // group live bets per round
  const liveGroups: LiveGroup[] = React.useMemo(() => {
    const map = new Map<number, LiveBet[]>();
    liveBets.forEach((b) => {
      const arr = map.get(b.roundId) || [];
      arr.push(b);
      map.set(b.roundId, arr);
    });
    return Array.from(map.entries()).map(([roundId, bets]) => {
      const r = rounds.find((x) => x.id === roundId);
      const msToSettle = r ? Math.max(0, r.settleAt - Date.now()) : 0;
      const msToLock = r ? Math.max(0, r.lockAt - Date.now()) : 0;
      const estBlock = head != null && r ? head + Math.round(msToSettle / BLOCK_MS) : null;
      return { roundId, estBlock, isLocked: msToLock <= 0, overdue: false, bets };
    });
  }, [liveBets, rounds, head]);

  // group ended bets per round (not per block: each contract settles in its own tx, so
  // the modes of one round land on different target blocks)
  const endedGroups: EndedGroup[] = React.useMemo(() => {
    const map = new Map<number, EndedBet[]>();
    ended.forEach((b) => {
      const arr = map.get(b.roundKey) || [];
      arr.push(b);
      map.set(b.roundKey, arr);
    });
    return Array.from(map.entries())
      .sort((a, b) => b[0] - a[0])
      .map(([key, bets]) => {
        const settledBets = bets.filter((b) => !b.unsettled);
        const totalStake = settledBets.reduce((s, b) => s + b.stake, 0);
        const totalPayout = settledBets.reduce((s, b) => s + b.payout, 0);
        const block = settledBets.reduce((m, b) => Math.max(m, b.block), 0);
        return { key, block, bets, settledBets, allUnsettled: settledBets.length === 0, totalStake, totalPayout, net: totalPayout - totalStake };
      });
  }, [ended]);

  const openDetail = (blockKey: string, mode: string, block?: number) => {
    setDetail({ blockKey, mode });
    if (block) fetchVerify(block);
  };

  return (
    <div style={wrap} onClick={onClose}>
      <motion.div
        initial={{ scale: .9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 260, damping: 22 }}
        style={panel} onClick={(e: React.MouseEvent) => e.stopPropagation()}
      >
        {/* close */}
        <button onClick={onClose} aria-label="Close"
          style={{ position: "absolute", top: 18, right: 22, background: "var(--nb-surface)", color: "var(--nb-ink)",
            border: "3px solid var(--nb-border)", borderRadius: 10, padding: 8, cursor: "pointer",
            boxShadow: "3px 3px 0 0 var(--nb-shadow-2)" }}>
          <X size={18} />
        </button>

        {/* header */}
        <div style={{ textAlign: "center", marginBottom: 8 }}>
          <div style={titleBox}>YOUR BETS</div>
          <div style={{ height: 6, background: "linear-gradient(90deg,var(--nb-ink-strong),var(--nb-muted),var(--nb-ink-strong))",
            borderRadius: 999, marginTop: 10, maxWidth: 480, marginLeft: "auto", marginRight: "auto" }} />
        </div>

        {/* toggle */}
        <div style={toggleWrap}>
          <button style={toggleBtn(tab === "live")} onClick={() => setTab("live")}>Live</button>
          <div style={toggleTrack} onClick={() => setTab(tab === "live" ? "ended" : "live")}>
            <motion.div
              animate={{ x: tab === "ended" ? 32 : 0 }}
              transition={{ type: "spring", stiffness: 500, damping: 30 }}
              style={{ width: 22, height: 22, background: "#fff", borderRadius: "50%", border: "2px solid var(--nb-border)" }}
            />
          </div>
          <button style={toggleBtn(tab === "ended")} onClick={() => setTab("ended")}>Ended</button>
        </div>

        {/* cards */}
        {tab === "live" ? (
          liveGroups.length === 0 ? (
            <EmptyState text={history.loaded ? "No live bets. Place a bet on an open round." : "Loading your bets from GIWA Sepolia…"} />
          ) : (
            <div style={cardGrid}>
              {liveGroups.map((g) => (
                <BetCard
                  key={`live-${g.roundId}`}
                  blockKey={`live-${g.roundId}`}
                  blockLabel={g.overdue ? "Pending" : g.estBlock != null ? `#${g.estBlock.toLocaleString()} ~` : "#…"}
                  highlightOrange={g.isLocked}
                  badgeKind="live"
                  betsByMode={byMode(g.bets)}
                  onModeClick={(m) => openDetail(`live-${g.roundId}`, m)}
                  liveBadge={<ScopeAnim />}
                />
              ))}
            </div>
          )
        ) : (
          endedGroups.length === 0 ? (
            <EmptyState text={!history.loaded ? "Loading your bets from GIWA Sepolia…" : history.scanning ? "Looking through older blocks for your bets…" : "No settled bets yet."} />
          ) : (() => {
            const totalPages = Math.max(1, Math.ceil(endedGroups.length / ENDED_PER_PAGE));
            const safePage = Math.min(endedPage, totalPages);
            const start = (safePage - 1) * ENDED_PER_PAGE;
            const pageGroups = endedGroups.slice(start, start + ENDED_PER_PAGE);
            return (
              <>
                <div style={cardGrid}>
                  {pageGroups.map((g) => {
                    const sb = g.settledBets;
                    const hasWin = sb.some((b) => b.win);
                    const hasRefund = sb.some((b) => !b.win && (b.refund || b.payout > 0));
                    const kind: "win" | "loss" | "refund" | "pending" =
                      g.allUnsettled ? "pending"
                      : hasWin ? "win"
                      : hasRefund && !sb.some((b) => betKind(b) === "loss") ? "refund"
                      : "loss";
                    const isPos = kind === "win" || (kind === "refund" && g.totalPayout > 0);
                    const sign = kind === "win" ? "+" : kind === "refund" ? "+" : "-";
                    const amt = kind === "loss" ? g.totalStake - g.totalPayout : g.totalPayout;
                    const footerBg = kind === "win" ? "#22c55e" : kind === "refund" ? "#f59e0b" : kind === "pending" ? "#64748b" : "#ef4444";
                    return (
                      <BetCard
                        key={`ended-${g.key}`}
                        blockKey={`ended-${g.key}`}
                        blockLabel={g.block > 0 ? `#${g.block.toLocaleString()}` : "Unsettled"}
                        badgeKind={kind}
                        badgeValue={kind === "pending" ? undefined : <><>{sign}</><Coin size={11} />{amt.toFixed(4)}</>}
                        betsByMode={byMode(g.bets)}
                        showPointsBadge
                        onModeClick={(m) => openDetail(`ended-${g.key}`, m, g.bets.find((b) => b.mode === m && b.block > 0)?.block)}
                        footer={g.block > 0 ? (
                          <a href={`${EXPLORER}/block/${g.block}`} target="_blank" rel="noreferrer"
                            style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
                              marginTop: 14, background: footerBg, color: "#fff",
                              border: "3px solid var(--nb-border)", borderRadius: 10, padding: "10px 12px",
                              fontWeight: 800, textDecoration: "none",
                              boxShadow: "3px 3px 0 0 var(--nb-shadow-2)" }}>
                            VERIFY <ExternalLink size={14} />
                          </a>
                        ) : undefined}
                      />
                    );
                  })}
                </div>
                {totalPages > 1 && (
                  <div style={{ display: "flex", justifyContent: "center", alignItems: "center",
                    gap: 12, marginTop: 22 }}>
                    <button
                      onClick={() => setEndedPage((p) => Math.max(1, p - 1))}
                      disabled={safePage <= 1}
                      style={{ background: "var(--nb-surface)", color: "var(--nb-ink-strong)", border: "3px solid var(--nb-border)",
                        borderRadius: 10, padding: "8px 14px", fontWeight: 800, cursor: "pointer",
                        boxShadow: "3px 3px 0 0 var(--nb-shadow-2)",
                        opacity: safePage <= 1 ? 0.4 : 1 }}>← Previous</button>
                    <span style={{ fontWeight: 800, fontFamily: "'JetBrains Mono',monospace" }}>
                      Page {safePage} / {totalPages}
                    </span>
                    <button
                      onClick={() => setEndedPage((p) => Math.min(totalPages, p + 1))}
                      disabled={safePage >= totalPages}
                      style={{ background: "var(--nb-surface)", color: "var(--nb-ink-strong)", border: "3px solid var(--nb-border)",
                        borderRadius: 10, padding: "8px 14px", fontWeight: 800, cursor: "pointer",
                        boxShadow: "3px 3px 0 0 var(--nb-shadow-2)",
                        opacity: safePage >= totalPages ? 0.4 : 1 }}>Next →</button>
                  </div>
                )}
              </>
            );
          })()
        )}

        {/* history scan progress (older bets keep arriving while this shows) */}
        {(history.scanning || history.error) && (
          <div style={{ textAlign: "center", marginTop: 16, fontSize: 12, fontWeight: 700, color: "var(--nb-muted)" }}>
            {history.error
              ? "Couldn't reach the GIWA RPC for some blocks. Retrying automatically…"
              : "Still loading your older bets…"}
          </div>
        )}

        {/* detail popup */}
        <AnimatePresence>
          {detail && (
            <ModeDetail
              detail={detail}
              liveGroups={liveGroups}
              endedGroups={endedGroups}
              verifyCache={verifyCache}
              onClose={() => setDetail(null)}
            />
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div style={{ background: "var(--nb-surface)", border: "3px dashed var(--nb-border)", borderRadius: 14,
      padding: 40, textAlign: "center", fontWeight: 700, color: "var(--nb-ink-2)" }}>
      {text}
    </div>
  );
}

function BetCard({
  blockKey, blockLabel, badgeKind, badgeValue, betsByMode, onModeClick, highlightOrange, liveBadge, footer, showPointsBadge,
}: {
  blockKey: string;
  blockLabel: string;
  badgeKind: "live" | "win" | "loss" | "refund" | "pending";
  badgeValue?: React.ReactNode;
  betsByMode: Record<string, any[]>;
  onModeClick: (mode: string) => void;
  highlightOrange?: boolean;
  liveBadge?: React.ReactNode;
  footer?: React.ReactNode;
  showPointsBadge?: boolean;
}) {
  const badge =
    badgeKind === "live"
      ? <div style={priceBadge("live")}><div style={{ fontSize: 11 }}>LIVE</div><div style={{ fontSize: 10, opacity: .9 }}>~ est</div></div>
      : <div style={priceBadge(badgeKind)}>
          <div style={{ fontSize: 11 }}>{badgeKind === "win" ? "WIN" : badgeKind === "refund" ? "REFUND" : badgeKind === "pending" ? "UNSETTLED" : "LOSS"}</div>
          <div style={{ fontSize: 11, marginTop: 2 }}>{badgeValue}</div>
        </div>;
  const ptsPill = (label: string, bonus?: boolean): React.CSSProperties => ({
    background: bonus ? "#facc15" : "#22c55e",
    color: bonus ? "#0a0a0a" : "#fff",
    border: "1.5px solid #000",
    borderRadius: 999,
    padding: "2px 7px",
    fontSize: 10,
    fontWeight: 900,
    fontFamily: "'JetBrains Mono',monospace",
    letterSpacing: ".02em",
    lineHeight: 1.2,
    boxShadow: "1.5px 1.5px 0 0 rgba(0,0,0,.85)",
    whiteSpace: "nowrap",
  });
  return (
    <div style={card(highlightOrange)}>
      {badge}
      <div style={{ ...blockTitle, color: highlightOrange ? "var(--nb-orange)" : "var(--nb-ink)" }}>{blockLabel}</div>
      {liveBadge}
      <div style={{ marginTop: 12 }}>
        {MODES.map((m) => {
          const active = (betsByMode[m.id]?.length ?? 0) > 0;
          return (
            <button key={m.id} className="ybets-row" style={modeRow(active)} onClick={() => onModeClick(m.id)}>
              <span style={checkBox(active)}>{active && <Check size={14} strokeWidth={3} />}</span>
              <span>{m.label}</span>
            </button>
          );
        })}
      </div>
      {footer}
    </div>
  );
}

function ModeDetail({
  detail, liveGroups, endedGroups, verifyCache, onClose,
}: {
  detail: { blockKey: string; mode: string };
  liveGroups: LiveGroup[];
  endedGroups: EndedGroup[];
  verifyCache: Record<number, any>;
  onClose: () => void;
}) {
  const meta = MODE_MAP[detail.mode];
  const isLive = detail.blockKey.startsWith("live-");
  let body: React.ReactNode = null;
  let title = meta?.label ?? detail.mode;

  const divider = (i: number, n: number) => n > 1 ? (
    <div key={`h${i}`} style={{ fontSize: 11, fontWeight: 900, letterSpacing: ".08em", color: "var(--nb-muted)", padding: "10px 0 0" }}>
      BET {i + 1} OF {n}
    </div>
  ) : null;

  if (isLive) {
    const id = Number(detail.blockKey.slice(5));
    const g = liveGroups.find((x) => x.roundId === id);
    const list = g?.bets.filter((b) => b.mode === detail.mode) ?? [];
    body = list.length ? (
      <>
        {list.map((bet, i) => (
          <React.Fragment key={i}>
            {divider(i, list.length)}
            <Row k="Your pick" v={bet.pick.toUpperCase()} mono />
            <Row k="Stake" v={<><Coin size={13} /> {bet.stake.toFixed(4)}</>} mono />
            {meta && meta.multiplier > 0 && <Row k="Potential win" v={<><Coin size={13} /> {(bet.stake * meta.multiplier).toFixed(4)}</>} mono />}
          </React.Fragment>
        ))}
        <Row k="Est. target block" v={g?.estBlock ? `#${g.estBlock.toLocaleString()} ~` : "–"} mono />
        <Row k="Status" v="PENDING" />
      </>
    ) : <NoBet />;
  } else {
    const key = Number(detail.blockKey.slice(6));
    const g = endedGroups.find((x) => x.key === key);
    const list = g?.bets.filter((b) => b.mode === detail.mode) ?? [];
    body = list.length ? (
      <>
        {list.map((bet, i) => {
          const v = bet.block ? verifyCache[bet.block] : undefined;
          let actual: React.ReactNode = "–";
          if (v?.block) {
            const s = deriveSignals(v.block);
            switch (detail.mode) {
              case "coinflip": actual = s.even ? "EVEN" : "ODD"; break;
              case "hilo": actual = s.hilo.toUpperCase(); break;
              case "digit": actual = s.digit.toUpperCase(); break;
              case "number": actual = s.mod100; break;
              case "txou": actual = s.txou.toUpperCase(); break;
              case "gasou": actual = s.gasou.toUpperCase(); break;
              case "closest": actual = s.mod1000; break;
              case "perfectblock": actual = `#${Number(v.block.number).toLocaleString()}`; break;
            }
          }
          if (!v?.block && detail.mode === "perfectblock" && bet.block) actual = `#${bet.block.toLocaleString()}`;
          const k = betKind(bet);
          const color = k === "win" ? "var(--nb-green)" : k === "refund" ? "var(--nb-amber)" : "var(--nb-red)";
          const node = k === "win" ? <>WIN +<Coin size={13} />{bet.payout.toFixed(4)}</>
            : k === "refund" ? <>REFUND +<Coin size={13} />{bet.payout.toFixed(4)}</>
            : <>LOSS -<Coin size={13} />{bet.stake.toFixed(4)}</>;
          return (
            <React.Fragment key={i}>
              {divider(i, list.length)}
              {bet.unsettled ? (
                <>
                  <Row k="Your pick" v={bet.pick.toUpperCase()} mono />
                  <Row k="Stake" v={<><Coin size={13} /> {bet.stake.toFixed(4)}</>} mono />
                  <Row k="Result" v="UNSETTLED" color="var(--nb-muted)" />
                </>
              ) : (
                <>
                  <Row k="Block" v={`#${bet.block.toLocaleString()}`} mono />
                  {v?.block?.hash && <Row k="Hash" v={v.block.hash} mono small />}
                  <Row k="Your pick" v={bet.pick.toUpperCase()} mono />
                  <Row k="Block produced" v={String(actual)} mono />
                  <Row k="Stake" v={<><Coin size={13} /> {bet.stake.toFixed(4)}</>} mono />
                  <Row k="Result" v={node} color={color} />
                </>
              )}
            </React.Fragment>
          );
        })}
      </>
    ) : <NoBet />;
  }

  return (
    <div style={{ ...wrap, background: "rgba(0,0,0,.5)" }} onClick={onClose}>
      <motion.div
        initial={{ scale: .85, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: .85, opacity: 0 }}
        transition={{ type: "spring", stiffness: 320, damping: 24 }}
        style={{ ...panel, width: "min(420px,100%)", padding: 24 }}
        onClick={(e: React.MouseEvent) => e.stopPropagation()}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <div style={{ ...titleBox, fontSize: 22, padding: "8px 16px" }}>{title}</div>
          <button onClick={onClose} style={{ background: "var(--nb-surface)", color: "var(--nb-ink)", border: "3px solid var(--nb-border)", borderRadius: 10,
            padding: 6, cursor: "pointer", boxShadow: "3px 3px 0 0 var(--nb-shadow-2)" }}>
            <X size={16} />
          </button>
        </div>
        {meta && <div style={{ fontSize: 13, color: "var(--nb-ink-2)", marginBottom: 12 }}>{meta.desc}</div>}
        <div style={{ background: "var(--nb-surface)", border: "3px solid var(--nb-border)", borderRadius: 12, padding: 14,
          boxShadow: "4px 4px 0 0 var(--nb-shadow-2)" }}>
          {body}
        </div>
      </motion.div>
    </div>
  );
}

function NoBet() {
  return <div style={{ textAlign: "center", padding: "12px 0", fontWeight: 700, color: "var(--nb-muted)" }}>
    You did not bet on this mode.
  </div>;
}
function Row({ k, v, mono, small, color }: { k: string; v: React.ReactNode; mono?: boolean; small?: boolean; color?: string }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center",
      gap: 12, padding: "8px 0", borderBottom: "1px dashed var(--nb-row-line)" }}>
      <span style={{ fontSize: 12, color: "var(--nb-muted)", textTransform: "uppercase", letterSpacing: ".08em", fontWeight: 700 }}>{k}</span>
      <span style={{
        fontFamily: mono ? "'JetBrains Mono',monospace" : "inherit",
        fontWeight: 800, fontSize: small ? 11 : 14, color: color || "var(--nb-ink)",
        wordBreak: "break-all", textAlign: "right", maxWidth: "65%",
      }}>{v}</span>
    </div>
  );
}
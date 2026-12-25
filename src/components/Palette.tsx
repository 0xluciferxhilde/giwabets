import React from "react";
import { Activity, BookOpen, Coins, CornerDownLeft, Dices, LayoutGrid, Search, Swords, Trophy, WalletCards } from "lucide-react";
import { MARKETS, num } from "../lib/markets";
import { headNow } from "../lib/blocks";
import { EXPLORER_URL } from "../lib/config";
import { navigate } from "../lib/router";
import { closeOverlay, openOverlay } from "../lib/ui";
import { useScrollLock } from "../ui/Dialog";
import GameIcon from "./GameIcon";

type Item = { id: string; group: string; label: string; note?: string; icon: React.ReactNode; words: string; run: () => void };

const page = (to: string) => () => { closeOverlay("search"); navigate(to); };
const PAGES: Item[] = [
  ["Games", "/", Dices, "home start front try"], ["All open rounds", "/rounds", LayoutGrid, "markets board table later"], ["PvP", "/pvp", Swords, "30 tiles ring wheel players people versus eth drand opponent mystery box bonanza"], ["Get free coins", "/mint", Coins, "mint gbets token claim faucet eth start balance"], ["My bets", "/portfolio", WalletCards, "portfolio guesses history profit"],
  ["Everybody's guesses", "/activity", Activity, "activity results settled feed payouts"], ["Ranks", "/leaderboard", Trophy, "leaderboard gbp points top nft"], ["How it works", "/docs", BookOpen, "docs help rules contracts fairness"], ["How PvP works", "/about", BookOpen, "about help rules payout calculator drand fee bonanza mystery box"],
].map(([label, to, Icon, words]: any) => ({ id: to, group: "Pages", label, icon: <Icon size={19} />, words: `${label} ${words}`.toLowerCase(), run: page(to) }));

/** Search over games and pages, plus any block by its number. Arrow keys move, Enter opens. */
export default function Palette({ onClose }: { onClose: () => void }) {
  const ref = React.useRef<HTMLDialogElement>(null);
  const list = React.useRef<HTMLUListElement>(null);
  const [q, setQ] = React.useState("");
  const [at, setAt] = React.useState(0);
  React.useEffect(() => { if (ref.current && !ref.current.open) ref.current.showModal(); }, []);
  useScrollLock();

  const items = React.useMemo<Item[]>(() => {
    const words = q.trim().toLowerCase();
    const out: Item[] = [];
    const n = Number(words.replace(/[#,\s]/g, ""));
    if (/^#?[\d,\s]+$/.test(words) && n > 0) {
      const head = headNow();
      if (head != null && n > head) out.push({ id: "future", group: "Block", label: `Block ${num(n)} doesn't exist yet`, note: `about ${num(n - head)} seconds away`, icon: <Tile />, words: "", run: () => {} });
      else out.push({ id: "block", group: "Block", label: `Block ${num(n)}`, note: "See what every game reads from it", icon: <Tile />, words: "", run: () => { closeOverlay("search"); openOverlay({ kind: "block", n }); } });
    }
    if (/^0x[0-9a-f]{40}$/.test(words)) out.push({ id: "addr", group: "Explorer", label: "Open this address", note: "on the GIWA explorer", icon: <Tile />, words: "", run: () => window.open(`${EXPLORER_URL}/address/${words}`, "_blank", "noopener") });
    if (/^0x[0-9a-f]{64}$/.test(words)) out.push({ id: "tx", group: "Explorer", label: "Open this transaction or block hash", note: "on the GIWA explorer", icon: <Tile />, words: "", run: () => window.open(`${EXPLORER_URL}/search-results?q=${words}`, "_blank", "noopener") });
    const all: Item[] = [
      ...MARKETS.map((m) => ({ id: m.id, group: "Games", label: m.label, note: m.question, icon: <GameIcon mode={m.id} size={32} />, words: `${m.question} ${m.label} ${m.desc} ${m.sides?.map((s) => s.label).join(" ") ?? ""}`.toLowerCase(), run: page(`/market/${m.slug}`) })),
      ...PAGES,
    ];
    return [...out, ...all.filter((i) => words.split(/\s+/).every((w) => i.words.includes(w)))];
  }, [q]);
  React.useEffect(() => setAt(0), [q]);
  React.useEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" }); }, [at]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setAt((a) => (a + 1) % Math.max(1, items.length)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setAt((a) => (a - 1 + items.length) % Math.max(1, items.length)); }
    else if (e.key === "Enter") { e.preventDefault(); items[at]?.run(); }
  };
  let group = "";
  return (
    <dialog ref={ref} className="g-dialog g-palette" aria-label="Search" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="g-palette-in">
        <label><Search size={19} aria-hidden="true" />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKeyDown} placeholder="Game, page or block number" role="combobox" aria-expanded="true" aria-controls="g-pal" aria-activedescendant={items[at] ? `g-pal-${items[at].id}` : undefined} />
          <button onClick={onClose} aria-label="Close search"><kbd>Esc</kbd></button>
        </label>
        <ul ref={list} id="g-pal" role="listbox" aria-label="Results">
          {items.length === 0 && <li className="none">Nothing matches "{q}". Try a game, a page or a block number.</li>}
          {items.map((it, i) => {
            const head = it.group !== group ? (group = it.group) : null;
            return (
              <React.Fragment key={it.id}>
                {head && <li className="group" role="presentation">{head}</li>}
                <li id={`g-pal-${it.id}`} role="option" aria-selected={i === at} onPointerMove={() => setAt(i)} onClick={it.run}>
                  <span className="ic">{it.icon}</span><span className="lb">{it.label}</span>{it.note && <span className="nt">{it.note}</span>}{i === at && <CornerDownLeft size={15} aria-hidden="true" />}
                </li>
              </React.Fragment>
            );
          })}
        </ul>
      </div>
    </dialog>
  );
}
const Tile = () => <svg width="24" height="18" viewBox="0 1 88 64" fill="currentColor"><path d="M8 3Q44 21 80 3Q84 2 85 6L87 47Q87 51 83 53Q44 73 5 53Q1 51 1 47L3 6Q4 2 8 3Z" /></svg>;

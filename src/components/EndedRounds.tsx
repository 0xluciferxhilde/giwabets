import React from "react";
import { History, ChevronDown } from "lucide-react";
import { MODES } from "../lib/modes";
import type { OnchainRound } from "../lib/chain";

/** Right-hand list of settled rounds. A row opens on click to show each mode's outcome. */
export default function EndedRounds({
  rounds, page, pages, onPage, onVerify,
}: {
  rounds: OnchainRound[];
  page: number;
  pages: number;
  onPage: (p: number) => void;
  onVerify: (block: number) => void;
}) {
  const [open, setOpen] = React.useState<number | null>(null);
  const rows = rounds.filter((r) => (r.targetBlock || r.result?.block));

  return (
    <aside className="side ended-panel">
      <div className="side-head"><History size={15} /> Ended Rounds</div>
      {rows.length === 0 && <div className="empty sm">No settled rounds yet.</div>}
      {rows.map((r) => {
        const b = (r.targetBlock || r.result?.block)!;
        const isOpen = open === r.id;
        const outcomes = (r.result?.outcomes ?? {}) as Record<string, string>;
        return (
          <div key={r.id} className={`ended-item${isOpen ? " open" : ""}`}>
            <button className="ended-head" onClick={() => setOpen(isOpen ? null : r.id)} aria-expanded={isOpen}>
              <span className="mono ended-block">#{b.number.toLocaleString()}</span>
              <span className="ended-time">{new Date(r.lockAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
              <ChevronDown size={14} className="ended-chev" />
            </button>
            {isOpen && (
              <div className="ended-body">
                {MODES.map((m) => (
                  <div key={m.id} className="ended-row">
                    <span>{m.label}</span>
                    <b className="mono">{outcomes[m.id] !== undefined && outcomes[m.id] !== "" ? String(outcomes[m.id]).toUpperCase() : "–"}</b>
                  </div>
                ))}
                <button className="verify-btn ended-verify" onClick={() => onVerify(b.number)}>Verify</button>
              </div>
            )}
          </div>
        );
      })}
      {pages > 1 && (
        <div className="ended-pager">
          <button className="verify-btn" disabled={page <= 1} onClick={() => onPage(Math.max(1, page - 1))} style={{ opacity: page <= 1 ? 0.4 : 1 }}>← Prev</button>
          <span>Page {page} / {pages}</span>
          <button className="verify-btn" disabled={page >= pages} onClick={() => onPage(Math.min(pages, page + 1))} style={{ opacity: page >= pages ? 0.4 : 1 }}>Next →</button>
        </div>
      )}
    </aside>
  );
}

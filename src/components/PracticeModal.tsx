import React from "react";
import { X, RotateCcw, Shield, ArrowRight } from "lucide-react";
import { MODES, HEX, signals as deriveSignals, type ModeId } from "../lib/modes";

const EXPLORER = "https://sepolia-explorer.giwa.io";

/** Real, already-settled GIWA Sepolia blocks — practice resolves against these,
 *  so the "Verify on explorer" link always works. No wallet, no ETH. */
const BLOCKS = [
  { number: 42569274, hash: "0x094c7d1c8933f8f3638ac6a1d3647fafc1cb505310cccfb0dc12ac80c10c68cd", txCount: 15, gasUsed: "2059638" },
  { number: 42499274, hash: "0x5a7d13df2e37f7aeaa6b5f3265c062a6849fe6cd98ffcc47397dfcd4e0d94f5c", txCount: 31, gasUsed: "4345811" },
  { number: 42419274, hash: "0xfb2768c940c9e21d69ab1352c6417acde2419770f8fa4371fb16c1259a4b28e3", txCount: 18, gasUsed: "4115017" },
  { number: 42285941, hash: "0x1659d6b475f957e7944b99946b25a79d3b11aef1031a663efeb5efc29bec25fc", txCount: 15, gasUsed: "2172657" },
  { number: 42169274, hash: "0x649beb6bd3d118b9b1bb9c55953ec9c220ac90a6520001423bb095054cb13b72", txCount: 34, gasUsed: "3010752" },
  { number: 42009274, hash: "0x4e155149c1fde749ff8bd06ed4ef949e23657dc1cb6628506d07d52fc5bad56c", txCount: 12, gasUsed: "2391227" },
];

type Outcome = { win: boolean; actual: string; detail: string };

function resolve(mode: ModeId, pick: string, block: typeof BLOCKS[number]): Outcome {
  const s = deriveSignals(block);
  switch (mode) {
    case "coinflip": return { win: pick === (s.even ? "even" : "odd"), actual: s.even ? "EVEN" : "ODD", detail: `hash mod 2 = ${s.even ? "EVEN" : "ODD"}` };
    case "hilo": return { win: pick === s.hilo, actual: s.hilo.toUpperCase(), detail: `last hex digit ${s.digit} = ${s.hilo.toUpperCase()}` };
    case "digit": return { win: pick === s.digit, actual: s.digit.toUpperCase(), detail: `last hex digit = ${s.digit.toUpperCase()}` };
    case "number": return { win: Number(pick) === s.mod100, actual: String(s.mod100), detail: `hash mod 100 = ${s.mod100}` };
    case "txou": return { win: pick === s.txou, actual: s.txou.toUpperCase(), detail: `${block.txCount} txns = ${s.txou.toUpperCase()}` };
    case "gasou": return { win: pick === s.gasou, actual: s.gasou.toUpperCase(), detail: `gas ${Number(block.gasUsed).toLocaleString()} = ${s.gasou.toUpperCase()}` };
    case "closest": {
      const d = Math.abs(Number(pick) - s.mod1000);
      return { win: d === 0, actual: String(s.mod1000), detail: `hash mod 1000 = ${s.mod1000}, you were ${d} away` };
    }
    case "perfectblock": return { win: Number(pick) === block.number, actual: `#${block.number.toLocaleString()}`, detail: `exact block was #${block.number.toLocaleString()}` };
  }
}

const card: React.CSSProperties = {
  background: "var(--nb-surface)", color: "var(--nb-ink)", border: "3px solid var(--nb-border)",
  borderRadius: 12, boxShadow: "2px 2px 0 0 var(--nb-shadow-2)", padding: "12px 14px",
};

export default function PracticeModal({ onClose }: { onClose: () => void }) {
  const [mode, setMode] = React.useState<ModeId>("coinflip");
  const [pick, setPick] = React.useState<string>("");
  const [blockIdx, setBlockIdx] = React.useState(() => Math.floor(Math.random() * BLOCKS.length));
  const [revealed, setRevealed] = React.useState(false);

  const meta = MODES.find((m) => m.id === mode)!;
  const block = BLOCKS[blockIdx];
  const out = revealed ? resolve(mode, pick, block) : null;

  const reset = (keepMode = true) => {
    setRevealed(false);
    setPick("");
    setBlockIdx((i) => (i + 1) % BLOCKS.length);
    if (!keepMode) setMode("coinflip");
  };

  const pickUI = () => {
    if (meta.kind === "binary") {
      return (
        <div style={{ display: "flex", gap: 10 }}>
          {meta.picks!.map((p) => (
            <button key={p} className="prac-pick" data-on={pick === p} onClick={() => { setPick(p); setRevealed(false); }}>
              {p.toUpperCase()}
            </button>
          ))}
        </div>
      );
    }
    if (mode === "digit") {
      return (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(8,1fr)", gap: 6 }}>
          {HEX.map((d) => (
            <button key={d} className="prac-pick sm" data-on={pick === d} onClick={() => { setPick(d); setRevealed(false); }}>{d.toUpperCase()}</button>
          ))}
        </div>
      );
    }
    const max = mode === "number" ? 99 : mode === "closest" ? 999 : undefined;
    const ph = mode === "number" ? "0 – 99" : mode === "closest" ? "0 – 999" : "block number";
    return (
      <input
        className="prac-input mono" inputMode="numeric" placeholder={ph}
        value={pick} onChange={(e) => { setPick(e.target.value.replace(/[^0-9]/g, "")); setRevealed(false); }}
        onKeyDown={(e) => { if (e.key === "Enter" && pick) setRevealed(true); }}
        max={max}
      />
    );
  };

  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
          <h3 style={{ margin: 0 }}>Practice <span style={{ color: "var(--accent-2)" }}>· free</span></h3>
          <button className="prac-x" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>
        <p className="sub" style={{ marginBottom: 14 }}>No wallet, no ETH — learn how every mode reads a real block. Make a pick, reveal the block, see the result.</p>

        {/* mode selector */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 6, marginBottom: 14 }}>
          {MODES.map((m) => (
            <button key={m.id} className="prac-mode" data-on={mode === m.id} onClick={() => { setMode(m.id); setPick(""); setRevealed(false); }}>
              {m.label}
            </button>
          ))}
        </div>

        <div style={{ ...card, marginBottom: 12 }}>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10 }}>{meta.desc}</div>
          {pickUI()}
        </div>

        {!revealed ? (
          <button className="prac-reveal" disabled={pick === ""} onClick={() => setRevealed(true)}>
            Reveal block <ArrowRight size={16} />
          </button>
        ) : (
          <>
            <div style={{ ...card, marginBottom: 10 }}>
              <div style={{ fontSize: 10, letterSpacing: ".14em", color: "var(--nb-muted)", fontWeight: 800, marginBottom: 6 }}>
                BLOCK #{block.number.toLocaleString()}
              </div>
              <div className="mono" style={{ fontSize: 11, wordBreak: "break-all", color: "var(--nb-ink-2)", lineHeight: 1.6 }}>
                {block.hash}
              </div>
              <div className="mono" style={{ fontSize: 12.5, marginTop: 8, color: "var(--nb-ink)" }}>
                {out!.detail} · you picked <b>{String(pick).toUpperCase()}</b>
              </div>
            </div>
            <div className="prac-result" data-win={out!.win}>
              {out!.win ? "✓ YOU WOULD WIN" : `✗ No win · block was ${out!.actual}`}
            </div>
            <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
              <a className="prac-verify" href={`${EXPLORER}/block/${block.number}`} target="_blank" rel="noreferrer">
                <Shield size={13} /> Verify on explorer
              </a>
              <button className="prac-again" onClick={() => reset()}><RotateCcw size={13} /> New block</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

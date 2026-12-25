import React from "react";
import { closeOverlay, openOverlay, useOverlays } from "../lib/ui";
import { useSettleWatch } from "../lib/settle";
import { usePvpWatch } from "../lib/pvpWatch";
import { useBlockFacts } from "../lib/blocks";
import { num } from "../lib/markets";
import { EXPLORER_URL } from "../lib/config";
import type { ModeId } from "../lib/modes";
import Dialog from "../ui/Dialog";
import BlockReader from "./BlockReader";
import Palette from "./Palette";
import { Skel } from "./bits";

/** Every dialog of the app, in the order they were opened. */
export default function Overlays() {
  const list = useOverlays();
  useSettleWatch();
  usePvpWatch();

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement | null)?.closest?.("input,textarea,select,[contenteditable]");
      if (((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing)) && !document.querySelector("dialog[open]")) {
        e.preventDefault();
        openOverlay({ kind: "search" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      {list.map((o) => {
        const close = () => closeOverlay(o.kind);
        switch (o.kind) {
          case "block": return <BlockDialog key="block" n={o.n} mode={o.mode} line={o.line} onClose={close} />;
          case "search": return <Palette key="search" onClose={close} />;
        }
      })}
    </>
  );
}

/** One block with every result worked out in the browser. */
function BlockDialog({ n, mode, line, onClose }: { n: number; mode?: ModeId; line?: number | null; onClose: () => void }) {
  const { data, failed } = useBlockFacts(n);
  return (
    <Dialog title={`Block ${num(n)}`} size="lg" onClose={onClose}>
      {failed ? <p className="g-note warn">This block couldn't be read from the GIWA network. It may not exist yet, or the network isn't answering.</p>
        : !data ? <div className="g-reader load"><Skel w="100%" h={360} /></div>
        : <BlockReader b={data} start={mode} line={line} />}
      <div className="g-dialog-foot">
        <p className="g-small g-muted">Your browser has just read this block from GIWA and worked everything out itself.</p>
        <div className="g-row">
          <a className="g-btn soft sm" href={`${EXPLORER_URL}/block/${n}`} target="_blank" rel="noreferrer">Compare on the explorer</a>
        </div>
      </div>
    </Dialog>
  );
}

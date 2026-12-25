import React from "react";
import { Check, Link2 } from "lucide-react";
import { toast } from "../ui/Toasts";

/** Copies the page's address, or opens the phone's own share sheet. */
export default function Share({ what, label }: { /** "this market" */ what: string; /** shows the button with words */ label?: string }) {
  const [done, setDone] = React.useState(false);
  const run = async () => {
    const url = window.location.href.split("#")[0];
    try {
      if (navigator.share && window.matchMedia("(pointer: coarse)").matches) { await navigator.share({ title: document.title, url }); return; }
      await navigator.clipboard.writeText(url);
      setDone(true);
      setTimeout(() => setDone(false), 1600);
    } catch (e) { if ((e as Error)?.name !== "AbortError") toast({ tone: "warn", title: "The link couldn't be copied", body: "Copy it from the address bar instead." }); }
  };
  const icon = done ? <Check size={label ? 16 : 18} /> : <Link2 size={label ? 16 : 18} />;
  if (label) return <button className="g-btn soft sm" onClick={run}>{icon}<span aria-live="polite">{done ? "Link copied" : label}</span></button>;
  return <button className="g-icon" onClick={run} aria-label={done ? "Link copied" : `Copy link to ${what}`} data-tip="Copy link">{icon}</button>;
}

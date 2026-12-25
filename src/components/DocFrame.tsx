import React from "react";
import { Link } from "../lib/router";

type Toc = ReadonlyArray<readonly [id: string, label: string]>;

/** Marks the section being read in the contents list. */
function useSection(toc: Toc) {
  const [on, setOn] = React.useState(toc[0][0]);
  React.useEffect(() => {
    const read = () => {
      let cur = toc[0][0];
      for (const [id] of toc) { const el = document.getElementById(id); if (el && el.getBoundingClientRect().top < 160) cur = id; }
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) cur = toc[toc.length - 1][0];
      setOn(cur);
    };
    read();
    window.addEventListener("scroll", read, { passive: true });
    return () => window.removeEventListener("scroll", read);
  }, [toc]);
  return on;
}

/** A long page to read, with its contents at the side. */
export default function DocFrame({ path, toc, className = "", children }: { path: string; toc: Toc; className?: string; children: React.ReactNode }) {
  const on = useSection(toc);
  // links from other pages can land on a section
  React.useEffect(() => { const el = window.location.hash ? document.getElementById(window.location.hash.slice(1)) : null; el?.scrollIntoView(); }, []);
  return (
    <main className="g-main" id="main">
      <div className="g-wrap g-docs">
        <nav className="g-toc" aria-label="On this page">
          <ul>{toc.map(([id, label]) => <li key={id}><Link to={`${path}#${id}`} aria-current={on === id ? "location" : undefined}>{label}</Link></li>)}</ul>
        </nav>
        <article className={`g-doc ${className}`}>{children}</article>
      </div>
    </main>
  );
}

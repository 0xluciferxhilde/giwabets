import { TILE } from "../components/GameIcon";

/** The green tick of a bet or a mint that went through. It draws itself once; `still` shows it finished. */
export default function Tick({ size = 72, still = false }: { size?: number; still?: boolean }) {
  return (
    <svg className={still ? "g-tick still" : "g-tick"} viewBox="0 0 88 66" width={size} height={size * 0.75} aria-hidden="true">
      <path className="ring" d={TILE} />
      <path className="tile" d={TILE} />
      <path className="mark" d="M27 39l12 12 22-24" pathLength={1} />
    </svg>
  );
}

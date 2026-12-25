
const DIGITS = "0123456789".split("");

/** A number whose digits roll to their new value. Screen readers get the plain text. */
export default function Roll({ value, className = "" }: { value: string; className?: string }) {
  const chars = [...value];
  return (
    <span className={`g-roll ${className}`}>
      <span className="g-sr">{value}</span>
      <span className="g-roll-in" aria-hidden="true">
        {chars.map((c, i) => {
          const fromRight = chars.length - i; // 999 to 1,000 adds a column on the left instead of moving all of them
          return c >= "0" && c <= "9"
            ? <span key={`d${fromRight}`} className="g-roll-d"><span style={{ transform: `translateY(${Number(c) * -10}%)` }}>{DIGITS.map((d) => <i key={d}>{d}</i>)}</span></span>
            : <span key={`s${fromRight}`} className="g-roll-s">{c}</span>;
        })}
      </span>
    </span>
  );
}

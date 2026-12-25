import { Link } from "../lib/router";
import { Empty } from "../components/bits";

export default function MissingPage() {
  return (
    <main className="g-main" id="main"><div className="g-wrap">
      <Empty title="There is no page at this address" action={<Link className="g-btn" to="/">See all games</Link>}>The link may be old or mistyped.</Empty>
    </div></main>
  );
}

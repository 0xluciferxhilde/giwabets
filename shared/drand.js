/**
 * drand.js: the public random numbers that decide PvP rounds. Used by the round engine and by the website.
 *
 * drand is run by a group of independent organisations (the League of Entropy). Its "quicknet" chain publishes a
 * signed number every 3 seconds, and nobody, not even they, can know it before. The PvP contract checks the
 * signature itself, so it doesn't matter who hands the number in.
 */
export const DRAND_CHAIN = "52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971";
export const DRAND_URLS = ["https://api.drand.sh", "https://drand.cloudflare.com", "https://api2.drand.sh"];
const GENESIS = 1_692_803_367, PERIOD = 3; // seconds

/** When a drand round is published, in seconds. */
export const drandTime = (round) => GENESIS + (Number(round) - 1) * PERIOD;
/** The page that shows a round's number, for people who want to check a result. */
export const drandUrl = (round) => `${DRAND_URLS[0]}/${DRAND_CHAIN}/public/${round}`;

/** { signature, randomness } of a round, or null while it can't be had. Asks every server; the first good answer counts. */
export async function getDrand(round, urls = DRAND_URLS, timeout = 5000) {
  const ask = async (url) => {
    const res = await fetch(`${url}/${DRAND_CHAIN}/public/${round}`, { signal: AbortSignal.timeout(timeout) });
    const j = res.ok ? await res.json() : null;
    if (Number(j?.round) !== Number(round) || !/^[0-9a-f]{96}$/.test(j.signature) || !/^[0-9a-f]{64}$/.test(j.randomness)) throw new Error("no number");
    return { signature: `0x${j.signature}`, randomness: `0x${j.randomness}` };
  };
  return Promise.any(urls.map(ask)).catch(() => null);
}

/** The tile a random number picks, 1 to 30, worked out the way the contract does it. */
export const tileOf = (randomness) => Number(BigInt(randomness) % 30n) + 1;

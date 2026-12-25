/** wallet.mjs: sends transactions from one wallet and keeps count of its nonces. */
import { keccak256 } from "viem";
import { CHAIN_ID, ethOf, rpc, rpcBatch, sleep } from "./chain.mjs";

const TIP = 1_000_000n;          // wei per gas; what GIWA's own gas price suggests, about 0.0000001 ETH per transaction
const STUCK_MS = 20_000;         // blocks come every second, so this long without a receipt means something is wrong

export class Wallet {
  constructor(account, log) {
    this.account = account;
    this.log = log;
    this.nonce = null;             // the next one to use
    this.mined = 0;                // transactions known to be mined; only ever goes up, whatever a slow node says
    this.clash = 0;                // how often another program had used our nonce
    this.tip = TIP;
    this.replace = false;          // the next send takes the place of what got stuck
    this.flight = new Map();       // key -> { key, hash, nonce, at, tx }: sent, not confirmed yet
  }

  async count(tag) { return Number(await rpc("eth_getTransactionCount", [this.account.address, tag])); }
  balance() { return ethOf(this.account.address); }

  /** What an earlier run sent just before it stopped should be on the chain before anything is planned. */
  async settleDown(seconds = 12) {
    for (let i = 0; i < seconds; i++) {
      const [mined, all] = [await this.count("latest"), await this.count("pending")];
      if (mined >= all) return;
      await sleep(1000);
    }
  }

  /** txs = [{ key, to, data, value, gas, label }]. Signs them in order and sends them together.
   *  They are tracked by their own hash, so an answer that gets lost on the way changes nothing:
   *  sending the very same transaction again is always safe. */
  async send(txs, baseFee) {
    if (!txs.length) return;
    // with nothing on its way the chain knows best: the wallet may have been used by hand in between
    if (!this.flight.size && !this.replace) this.nonce = Math.max(this.mined, await this.count("pending"));
    this.replace = false;
    const fee = { maxPriorityFeePerGas: this.tip, maxFeePerGas: baseFee * 20n + this.tip };
    let open = [];
    for (const tx of txs) {
      const nonce = this.nonce++;
      const raw = await this.account.signTransaction({ chainId: CHAIN_ID, type: "eip1559", to: tx.to, data: tx.data, gas: tx.gas, nonce, value: tx.value ?? 0n, ...fee });
      const f = { key: tx.key, hash: keccak256(raw), nonce, at: Date.now(), tx, raw };
      this.flight.set(tx.key, f);
      open.push(f);
    }
    const refused = [];
    for (let i = 0; open.length && i < 4; i++) {
      if (i) await sleep(500 * i);
      const res = await rpcBatch(open.map((f) => ["eth_sendRawTransaction", [f.raw]])).catch(() => null);
      if (!res) continue;
      open = open.filter((f, k) => {
        const { result, error } = res[k];
        if (result || /already known|already imported|nonce too low/i.test(error)) return false; // it's out, or mined already
        if (/rate|limit exceeded|time|no answer|busy|try again/i.test(error)) return true;
        refused.push([f, error]);
        return false;
      });
    }
    for (const [f, error] of refused) this.log(`! ${f.tx.label}: ${error}`);
    if (refused.length) await this.startOver();
  }

  /** Looks up what was sent. Returns finished ones as { key, ok, receipt, tx }. */
  async confirm() {
    if (!this.flight.size) return [];
    const list = [...this.flight.values()];
    const res = await rpcBatch(list.map((f) => ["eth_getTransactionReceipt", [f.hash]]));
    const done = [];
    res.forEach((r, i) => {
      const f = list[i];
      if (!r.result) return;
      this.flight.delete(f.key);
      this.mined = Math.max(this.mined, f.nonce + 1);
      done.push({ key: f.key, ok: r.result.status === "0x1", receipt: r.result, tx: f.tx });
    });
    if (done.length) this.tip = TIP;
    const late = [...this.flight.values()].filter((f) => Date.now() - f.at > STUCK_MS);
    if (late.length) {
      this.mined = Math.max(this.mined, await this.count("latest"));
      const used = late.filter((f) => f.nonce < this.mined); // mined, so there is a receipt, unless somebody else's transaction used the nonce
      const taken = used.filter((f) => (f.misses = (f.misses || 0) + 1) >= 8);
      for (const f of taken) {
        this.flight.delete(f.key);
        this.log(`! ${f.tx.label}: another transaction took its place`);
      }
      if (taken.length) this.clash++;
      if (late.length > used.length) {
        this.log(`! ${late.length - used.length} transaction(s) were not picked up; sending again with a higher fee`);
        await this.startOver();
      }
    }
    return done;
  }

  /** Forgets what is still on its way. The next sends use the same nonces with a higher fee, so they replace it. */
  async startOver() {
    this.mined = Math.max(this.mined, await this.count("latest"));
    this.flight.clear();
    this.nonce = this.mined;
    this.replace = true;
    this.tip = this.tip * 3n < TIP * 100n ? this.tip * 3n : TIP * 100n;
  }

  /** Sends one transaction and waits for it. Tries again when something else used its place. */
  async run(tx, times = 4) {
    for (let i = 0; i < times; i++) {
      const block = await rpc("eth_getBlockByNumber", ["latest", false]);
      await this.send([{ key: tx.label, ...tx }], BigInt(block.baseFeePerGas));
      while (this.flight.size) {
        await sleep(900);
        for (const d of await this.confirm().catch(() => [])) return d;
      }
    }
    throw new Error(`${tx.label}: it doesn't get through. Is another program sending from ${this.account.address}?`);
  }
}

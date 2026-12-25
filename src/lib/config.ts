/** config.ts — single source of truth for backend + chain endpoints. */

/** Backend API base URL (cross-origin subdomain). */
export const API_BASE =
  (import.meta as any).env?.VITE_API_URL || "https://giwabetapi.test-hub.xyz";

/** WalletConnect / Reown project ID (free at https://cloud.reown.com). Needed for
 *  QR / mobile wallets; browser-extension wallets work without it. */
export const WALLETCONNECT_PROJECT_ID =
  (import.meta as any).env?.VITE_WALLETCONNECT_PROJECT_ID || "giwabets";

/** GIWA Sepolia testnet */
export const CHAIN_ID = 91342;
export const CHAIN_ID_HEX = "0x164ce";
export const CHAIN_NAME = "GIWA Sepolia";
export const RPC_URL = "https://sepolia-rpc.giwa.io";
export const EXPLORER_URL = "https://sepolia-explorer.giwa.io";
export const NATIVE_CURRENCY = { name: "ETH", symbol: "ETH", decimals: 18 } as const;
/** GIWA Sepolia makes one block per second (measured over 86,400 blocks); used to
 *  estimate the block number a round will settle on. */
export const BLOCK_MS = 1000;

/** Leaderboard API, points/index.mjs (cross-origin subdomain on the VPS). */
export const POINTS_API =
  (import.meta as any).env?.VITE_POINTS_API || "https://g-api.test-hub.xyz";

/** Social / external links shown in the footer. Update X_URL to the real handle. */
export const X_URL = (import.meta as any).env?.VITE_X_URL || "https://x.com/giwabets";
export const GITHUB_URL = "https://github.com/0xluciferxhilde/giwabets";

/** Where free GIWA Sepolia test ETH comes from, the most generous first. */
export const FAUCETS = [
  { name: "Nodit", url: "https://faucet.lambda256.io/giwa-sepolia", gives: 0.01, note: "" }, // enough for the free coins in one go
  { name: "Alchemy", url: "https://www.alchemy.com/faucets/giwa-sepolia", gives: 0.1, note: "only for wallets with 0.001 ETH and some activity on Ethereum mainnet" },
  { name: "GIWA", url: "https://faucet.giwa.io/", gives: 0.005, note: "" },
] as const;

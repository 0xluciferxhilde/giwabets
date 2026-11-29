/** config.ts — single source of truth for backend + chain endpoints. */

/** Backend API base URL (cross-origin subdomain). */
export const API_BASE =
  (import.meta as any).env?.VITE_API_URL || "https://giwabetapi.test-hub.xyz";

/** WalletConnect / Reown project ID (free at https://cloud.reown.com). Needed for
 *  QR / mobile wallets; browser-extension wallets work without it. */
export const WALLETCONNECT_PROJECT_ID =
  (import.meta as any).env?.VITE_WALLETCONNECT_PROJECT_ID || "betsonblock-giwa";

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

/** House wallet that collects stakes and pays winners. */
export const HOUSE_ADDRESS = "0x809be5c77b5167C1C189FC5F658CC97C2c4A1811";

/** Points / leaderboard indexer API (cross-origin subdomain on the VPS). */
export const POINTS_API =
  (import.meta as any).env?.VITE_POINTS_API || "https://giwabets-api.test-hub.xyz";

/** Social / external links shown in the footer. Update X_URL to the real handle. */
export const X_URL = (import.meta as any).env?.VITE_X_URL || "https://x.com/giwabets";
export const GITHUB_URL = "https://github.com/0xluciferxhilde/giwabets";

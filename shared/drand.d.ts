export const DRAND_CHAIN: string;
export const DRAND_URLS: string[];
export function drandTime(round: number | bigint | string): number;
export function drandUrl(round: number | bigint | string): string;
export function getDrand(round: number, urls?: string[], timeout?: number): Promise<{ signature: `0x${string}`; randomness: `0x${string}` } | null>;
export function tileOf(randomness: string): number;

// CoinGecko API client (Pro API, Analyst plan).
// Uses only Node built-in fetch. No third-party packages.
// Key comes from .env only; never logged, never committed.
import { CONFIG, loadEnv } from "./config.ts";

export class MissingKeyError extends Error {
  constructor() {
    super("COINGECKO_API_KEY not set: copy .env.example to .env and put the shared Analyst key in it (key never enters the repo, files, or chat).");
    this.name = "MissingKeyError";
  }
}

export function getApiKey(): string {
  const key = loadEnv().COINGECKO_API_KEY ?? process.env.COINGECKO_API_KEY ?? "";
  if (!key || key === "<redacted>") throw new MissingKeyError();
  return key;
}

async function cg(path: string, params: Record<string, string> = {}): Promise<unknown> {
  const key = getApiKey();
  const url = new URL(CONFIG.apiBase + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url, { headers: { "x-cg-pro-api-key": key } });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`CoinGecko ${path} -> HTTP ${res.status}: ${body.slice(0, 300)}`);
  }
  return res.json();
}

// Endpoint chain (判断 §8 item 1, recipe trading-screener order):
// megafilter -> token info -> holders/traders -> PnL.
export async function megafilterPools(): Promise<unknown> {
  return cg("/onchain/pools/megafilter", {
    networks: "solana",
    reserve_in_usd_min: String(CONFIG.reserveInUsdMin),
    h24_volume_usd_min: String(CONFIG.h24VolumeUsdMin),
    checks: "good_gt_score", // no_honeypot does NOT support Solana (Kit pitfall #1)
  });
}

export async function tokenInfo(addresses: string[]): Promise<unknown> {
  return cg(`/onchain/networks/solana/tokens/multi/${addresses.join(",")}`, {
    include: "top_pools",
  });
}

export async function topHolders(tokenAddress: string): Promise<unknown> {
  // Token-level endpoint: pool-level /pools/{pool}/top_holders 404s for every
  // pool (verified 2026-12-09: megafilter pool + Raydium SOL/USDC pool both 404).
  return cg(`/onchain/networks/solana/tokens/${tokenAddress}/top_holders`, {
    holders: "20",
  });
}

export async function topTraders(tokenAddress: string): Promise<unknown> {
  // Beta: only covers tokens created after 2023-09-01; excludes stablecoins
  // and wrapped native tokens (Kit pitfall #2).
  return cg(`/onchain/networks/solana/tokens/${tokenAddress}/top_traders`, {
    traders: "20",
    sort: "realized_pnl_usd_desc",
  });
}

export async function walletPnl(walletAddress: string): Promise<unknown> {
  return cg(`/onchain/wallets/${walletAddress}/pnl`, { networks: "solana" });
}

export async function poolOhlcv(poolAddress: string, timeframe = "day", limit = "30"): Promise<unknown> {
  return cg(`/onchain/networks/solana/pools/${poolAddress}/ohlcv/${timeframe}`, {
    limit,
  });
}

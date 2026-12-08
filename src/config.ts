// Config: thresholds and defaults, frozen per 判断结论 §2.
// No secrets here. The API key lives only in .env (never committed).
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

export function loadEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  const envPath = join(ROOT, ".env");
  if (existsSync(envPath)) {
    for (const line of readFileSync(envPath, "utf8").split("\n")) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
  return env;
}

export const CONFIG = {
  // CoinGecko Pro API (Analyst plan). Key only from .env.
  apiBase: "https://pro-api.coingecko.com/api/v3",
  // Megafilter gates (判断 §2 / §3): only pools above these enter the table.
  reserveInUsdMin: 50000,
  h24VolumeUsdMin: 100000,
  // Default pair and holding period (判断 §1).
  defaultPair: "SOL/USDC",
  defaultHoldingDays: 30,
  // Risk flags (判断 §2): pool age < 7d, TVL < $50k, 24h volume swing > 50%
  // vs 7d mean, top-10 holders > 50%, mint authority not revoked.
  poolAgeDaysFlag: 7,
  tvlUsdFlag: 50000,
  volumeSwingFlag: 0.5,
  top10HoldersFlag: 0.5,
  // Static site cache (判断 §3): 15 minutes, last-updated time shown in UI.
  cacheMinutes: 15,
  // DEXs compared, same pair across all three (判断 §1).
  dexes: ["Raydium", "Orca", "Meteora"],
} as const;

// Endpoint chain check (实现 ① 第一步, 判断 §8 item 1).
// Order: megafilter -> token info -> holders/traders -> PnL.
// Uses only real pool/token/wallet addresses returned by the previous step.
// No mock data, no invented pools, no invented yields.
// Run: npm run chain   (needs .env with the shared Analyst key)
// Every call + result is logged to logs/endpoint-chain-<timestamp>.json.
import { writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  megafilterPools,
  tokenInfo,
  topHolders,
  topTraders,
  walletPnl,
  MissingKeyError,
} from "../coingecko.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const LOG_DIR = join(ROOT, "logs");
const callLog: Array<{ step: string; endpoint: string; ok: boolean; status?: string; note?: string }> = [];

function log(step: string, endpoint: string, ok: boolean, note = ""): void {
  callLog.push({ step, endpoint, ok, note });
  console.log(`[${ok ? "OK " : "FAIL"}] ${step} ${endpoint} ${note}`);
}

function firstPool(data: unknown): { address: string; tokenAddress: string } {
  const list = (data as { data?: Array<{ id?: string; attributes?: { address?: string; base_token_price_usd?: string }; relationships?: { base_token?: { data?: { id?: string } } } }> }).data ?? [];
  const pool = list[0];
  if (!pool) throw new Error("megafilter returned no pools");
  const address = pool.attributes?.address ?? (pool.id ?? "").replace("solana_", "");
  const tokenId = pool.relationships?.base_token?.data?.id ?? "";
  const tokenAddress = tokenId.replace("solana_", "");
  if (!address || !tokenAddress) throw new Error("megafilter pool missing address/token id");
  return { address, tokenAddress };
}

async function main(): Promise<void> {
  mkdirSync(LOG_DIR, { recursive: true });
  try {
    const mega = await megafilterPools();
    const poolCount = Array.isArray((mega as { data?: unknown[] }).data)
      ? (mega as { data: unknown[] }).data.length
      : 0;
    log("1-megafilter", "/onchain/pools/megafilter", true, `${poolCount} pools`);
    const { address: poolAddress, tokenAddress } = firstPool(mega);
    log("pick", "first pool from megafilter", true, `pool=${poolAddress} token=${tokenAddress}`);

    const info = await tokenInfo([tokenAddress]);
    const pools = (info as { data?: unknown[] }).data ?? [];
    log("2-token-info", "/onchain/networks/solana/tokens/multi", true, `${pools.length} token(s), top_pools included`);

    await topHolders(tokenAddress);
    log("3-top-holders", "/onchain/networks/solana/tokens/{token}/top_holders", true, "holders=20");

    const traders = await topTraders(tokenAddress);
    // Response shape: data is an OBJECT { id, type: "top_trader",
    // attributes: { traders: [{ address, realized_pnl_usd, ... }] } },
    // not an array (verified 2026-12-09: 200, traders array inside attributes).
    const traderList =
      (traders as { data?: { attributes?: { traders?: Array<{ address?: string }> } } }).data?.attributes?.traders ?? [];
    log("4-top-traders", "/onchain/networks/solana/tokens/{token}/top_traders", true, `${traderList.length} trader(s)`);
    const wallet = traderList[0]?.address;
    if (!wallet) throw new Error("top_traders returned no wallet address for PnL step");

    await walletPnl(wallet);
    log("5-wallet-pnl", "/onchain/wallets/{address}/pnl", true, `wallet=${wallet}`);

    console.log("ENDPOINT CHAIN: ALL 5 STEPS OK");
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const isKey = err instanceof MissingKeyError;
    callLog.push({
      step: "chain",
      endpoint: isKey ? "(not attempted: no key)" : "(attempted)",
      ok: false,
      note: msg,
    });
    console.error(`ENDPOINT CHAIN: FAILED — ${msg}`);
    process.exitCode = 1;
  } finally {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    writeFileSync(
      join(LOG_DIR, `endpoint-chain-${stamp}.json`),
      JSON.stringify({ ranAt: new Date().toISOString(), calls: callLog }, null, 2),
    );
    console.log(`call log written to logs/endpoint-chain-${stamp}.json`);
  }
}

await main();

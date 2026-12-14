// LP Position Planner server: static page + /api/pools proxy.
// The CoinGecko key stays server-side (read from .env); the browser only
// ever sees computed pool data. Paper only: no wallet, no real money.
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { getApiKey } from "./coingecko.ts";
import { CONFIG } from "./config.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = join(ROOT, "public");
const PORT = Number(process.argv[2] ?? 5174);
const CACHE_MS = CONFIG.cacheMinutes * 60 * 1000;

// Known mints for the pairs offered in the UI. The server verifies each
// mint's symbol against the API before use, so a wrong mint fails loudly
// instead of silently showing another token's pools.
const MINTS: Record<string, string> = {
  SOL: "So11111111111111111111111111111111111111112",
  USDC: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  USDT: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
  BONK: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
  JUP: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
};
const DEX_FAMILY: [RegExp, string][] = [
  [/^raydium/, "Raydium"],
  [/^orca/, "Orca"],
  [/^meteora/, "Meteora"],
];

const cache = new Map<string, { at: number; body: string }>();

async function cg(path: string): Promise<any> {
  const res = await fetch(CONFIG.apiBase + path, {
    headers: { "x-cg-pro-api-key": getApiKey(), accept: "application/json" },
  });
  if (!res.ok) throw new Error(`CoinGecko ${path} -> HTTP ${res.status}`);
  return res.json();
}

async function poolsForPair(pair: string) {
  const [baseSym, quoteSym] = pair.split("/");
  const baseMint = MINTS[baseSym];
  if (!baseMint || !MINTS[quoteSym]) throw new Error(`unsupported pair ${pair}`);
  const info = await cg(`/onchain/networks/solana/tokens/${baseMint}`);
  const symbol = info?.data?.attributes?.symbol;
  if (String(symbol).toUpperCase() !== baseSym) {
    throw new Error(`mint symbol mismatch: expected ${baseSym}, API says ${symbol}`);
  }
  let all: any[] = [];
  for (let page = 1; page <= 3; page++) {
    const r = await cg(`/onchain/networks/solana/tokens/${baseMint}/pools?page=${page}`);
    all = all.concat(r.data ?? []);
  }
  const nameRe = new RegExp(`^${baseSym}\\s*/\\s*${quoteSym}$|^${quoteSym}\\s*/\\s*${baseSym}$`);
  const matched = all.filter((p) => nameRe.test(p.attributes?.name ?? ""));
  const best = new Map<string, any>();
  for (const p of matched) {
    const dexId = p.relationships?.dex?.data?.id ?? "";
    const fam = DEX_FAMILY.find(([re]) => re.test(dexId))?.[1];
    if (!fam) continue;
    const cur = best.get(fam);
    if (!cur || Number(p.attributes.reserve_in_usd) > Number(cur.attributes.reserve_in_usd)) {
      best.set(fam, p);
    }
  }
  const pools = [];
  for (const [family, p] of best) {
    const a = p.attributes;
    let closes: number[] = [];
    try {
      const o = await cg(`/onchain/networks/solana/pools/${a.address}/ohlcv/day?aggregate=1&limit=100`);
      const list = o?.data?.attributes?.ohlcv_list ?? [];
      closes = list.map((c: number[]) => c[4]).reverse(); // oldest -> newest
    } catch { /* IL shows as unavailable, never invented */ }
    pools.push({
      family,
      dexId: p.relationships?.dex?.data?.id,
      name: a.name,
      address: a.address,
      reserveUsd: Number(a.reserve_in_usd),
      volume24hUsd: Number(a.volume_usd?.h24 ?? 0),
      priceUsd: Number(a.base_token_price_usd),
      priceChange24hPct: Number(a.price_change_percentage?.h24 ?? 0),
      txns24h: (a.transactions?.h24?.buys ?? 0) + (a.transactions?.h24?.sells ?? 0),
      poolCreatedAt: a.pool_created_at,
      closes,
    });
  }
  pools.sort((x, y) => y.reserveUsd - x.reserveUsd);
  return { pair, updatedAt: new Date().toISOString(), pools };
}

const MIME: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css" };

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  try {
    if (url.pathname === "/api/pools") {
      const pair = (url.searchParams.get("pair") ?? "SOL/USDC").toUpperCase();
      const hit = cache.get(pair);
      if (hit && Date.now() - hit.at < CACHE_MS) {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(hit.body);
        return;
      }
      const body = JSON.stringify(await poolsForPair(pair));
      cache.set(pair, { at: Date.now(), body });
      res.writeHead(200, { "content-type": "application/json" });
      res.end(body);
      return;
    }
    const rel = url.pathname === "/" ? "index.html" : url.pathname.replace(/^\//, "");
    const file = join(PUBLIC, rel);
    if (!file.startsWith(PUBLIC) || !existsSync(file)) { res.writeHead(404); res.end("404"); return; }
    res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
    res.end(readFileSync(file));
  } catch (err) {
    res.writeHead(500, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
  }
}).listen(PORT, "127.0.0.1", () => console.log(`LP Position Planner http://127.0.0.1:${PORT}/`));

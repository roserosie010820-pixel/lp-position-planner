// Calculation core (判断 §2, frozen wording).
// Fee income and impermanent loss are OUR OWN calculations, not CoinGecko
// fields. The UI and README both say so.
// Paper only: no wallet connection, no real money moves, no yield promises.

// Fee income: pool 24h volume x fee rate x (your amount / pool TVL),
// scaled to the holding period. Volume is the past 24h; it will change.
export function feeIncome(
  h24VolumeUsd: number,
  feeRate: number,
  userAmountUsd: number,
  poolTvlUsd: number,
  holdingDays: number,
): number {
  if (poolTvlUsd <= 0) return 0;
  const dailyFees = h24VolumeUsd * feeRate * (userAmountUsd / poolTvlUsd);
  return dailyFees * holdingDays;
}

// Impermanent loss: IL = 2*sqrt(r)/(1+r) - 1, r = end price / start price.
// Returns the fraction (negative = loss). Show start price, end price,
// r and IL% together, never IL% alone.
export function impermanentLoss(startPrice: number, endPrice: number): {
  startPrice: number;
  endPrice: number;
  r: number;
  il: number;
} {
  const r = endPrice / startPrice;
  const il = (2 * Math.sqrt(r)) / (1 + r) - 1;
  return { startPrice, endPrice, r, il };
}

// Net estimate: fee income (over the period) minus impermanent loss
// (over the period, on the invested amount). Show fee, IL and net as
// three parallel rows; never show net alone (net hides assumptions).
export function netEstimate(feeIncomeUsd: number, ilFraction: number, userAmountUsd: number): {
  feeIncomeUsd: number;
  ilUsd: number;
  netUsd: number;
} {
  const ilUsd = ilFraction * userAmountUsd;
  return { feeIncomeUsd, ilUsd, netUsd: feeIncomeUsd + ilUsd };
}

export type PoolRiskInput = {
  poolAgeDays: number;
  tvlUsd: number;
  h24VolumeUsd: number;
  h24Volume7dMeanUsd: number;
  top10HoldersShare: number; // 0..1
  mintAuthorityRevoked: boolean;
};

// Five flags (判断 §2), one per result row.
export function riskFlags(p: PoolRiskInput): string[] {
  const flags: string[] = [];
  if (p.poolAgeDays < 7) flags.push("pool-age<7d");
  if (p.tvlUsd < 50000) flags.push("tvl<$50k");
  if (p.h24Volume7dMeanUsd > 0 && Math.abs(p.h24VolumeUsd - p.h24Volume7dMeanUsd) / p.h24Volume7dMeanUsd > 0.5) {
    flags.push("volume-swing>50%");
  }
  if (p.top10HoldersShare > 0.5) flags.push("top10-holders>50%");
  if (!p.mintAuthorityRevoked) flags.push("mint-authority-not-revoked");
  return flags;
}

// Plain-language line shown under every result (判断 §2).
export const PLAIN_LINE =
  "这个数字是按过去 X 天算的，过去不代表未来；无常损失是按历史价格算的，价格再动它就变。";

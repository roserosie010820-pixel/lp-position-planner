# LP 仓位规划器 (LP Position Planner)

帮 LP 在 Solana 上选池子：同一 pair 在 Raydium / Orca / Meteora 的池子横向比，每个池子用真实交易量与价格历史算手续费收入 vs 无常损失，风险摆在每个结果旁边。**只 paper，不真挪钱、不接钱包。**

> Powered by CoinGecko · Data by Coingecko API

参赛：Superteam × CoinGecko 黑客松，Long Tail: Trading & Financial Markets 赛道。提交截止 2026-12-15 23:59 UTC（= 12-16 07:59 CST，推算；提交前在提交页再核一次）。

## 用户与问题

- 用户：想在 Solana 上做 LP、但算不清“手续费赚多少、无常损失亏多少”的持币者/小 LP。
- 问题：手续费收入和无常损失是两个数，没人把它们用同一组真实数据算出来放一起比；同 pair 不同池子的费率、交易量、TVL 各不相同，不横向比就选不对。
- 用法：选一个 pair（默认 SOL/USDC）→ 输入拟投金额 + 持有期限（7/30/90 天，默认 30 天）→ 得到三家 DEX 的池子横向对比表（手续费收入 / 无常损失 / 净估计三行并列 + 风险 flags）。

## Setup

```bash
# 1. 复制环境变量模板（真 key 只进 .env，绝不进仓库）
cp .env.example .env
# 把共用的那套 Analyst key 填进 .env 的 COINGECKO_API_KEY= 后面

# 2. 跑端点链（megafilter → token info → holders/traders → PnL）
npm run chain

# 3. 本地看静态站
npx serve public   # 或任意静态服务器
```

要求：Node ≥ 22（只用 Node 内置 fetch，零第三方依赖，`npm install` 不需要）。实现 ① 阶段：骨架 + 端点链；核心对比表在实现 ②。

## .env.example

```env
# CoinGecko API key (Analyst plan, shared across 4 Superteam projects).
# Get the key from the team vault; NEVER commit a real key.
COINGECKO_API_KEY=<redacted>
```

## How Coingecko API is used

每个数字都来自 CoinGecko 端点，数字旁边标端点；同一输入两次跑结果一致（调用记录在 `logs/`）。

| 用途 | 端点 | 用在哪 |
|---|---|---|
| 筛池 | `GET /onchain/pools/megafilter`（networks=solana，reserve_in_usd_min=50000，h24_volume_usd_min=100000，checks=good_gt_score） | 只进门槛以上的池子；`no_honeypot` 不支持 Solana，改用 `good_gt_score` |
| 池子详情 | `GET /onchain/networks/solana/tokens/multi/{addresses}`（include=top_pools） | 费率、TVL、top 池子 |
| Token 信息 | 同上（tokens info） | mint_authority / freeze_authority（flag 用） |
| 持有人 | `GET /onchain/networks/solana/pools/{pool}/top_holders`（holders=20） | 集中度 flag（top 10 占比 > 50% 旗） |
| 交易者 | `GET /onchain/networks/solana/tokens/{token}/top_traders`（traders=20，sort=realized_pnl_usd_desc） | 卖压参考；Beta，只覆盖 2023-09-01 后建的 token，不含稳定币与 wrapped 原生 token |
| 价格历史 | `GET /onchain/networks/solana/pools/{pool}/ohlcv/{timeframe}` | IL 计算的 r（期末价/期初价） |
| 用户仓位（可选） | `GET /onchain/wallets/{address}/pnl`（networks=solana） | 可选功能，不做也行 |

**费用与无常损失由本项目自算，非 CoinGecko 字段。**

- 手续费收入 = 池子 24h 交易量 × 费率 ×（拟投金额 / 池子 TVL），按持有期限折算。假设写进每个结果旁边：“按过去 24 小时交易量算，交易量会变”。
- 无常损失 IL = 2·√r/(1+r) − 1，r = 期末价/期初价。展示期初价、期末价、r、IL% 四个数全列，不只给 IL%。
- 净估计 = 手续费收入（期限内）− 无常损失（期限内，按拟投金额算）。手续费、无常损失、净值三行并列，不许只给净值。
- 风险 flags（每结果旁边）：池龄 < 7 天；TVL < $50k；24h 交易量波动 > 50%（vs 7 天均值）；top 10 holders 占比 > 50%；mint_authority 未撤销。大白话一行：“这个数字是按过去 X 天算的，过去不代表未来；无常损失是按历史价格算的，价格再动它就变。”
- 不秀收益：不写“预期收益率”标题，不写“年化 XX%”大字，不排序推荐“最赚钱的池子”（排序按净估计，标题写“净估计排序”）。

缓存策略：静态站缓存 15 分钟，页面显示最后更新时间。Analyst plan：500k calls、500 RPM，免费到 12-31；按 plan 限流，不超限、不绕限。

## How Solana is used

产品本身就是链上池子数据：Raydium / Orca / Meteora 三家 DEX 的同 pair 池子横向比，输入全是 Solana 链上池子数据（megafilter、tokens/multi、OHLCV、top holders、top traders）。不接用户钱包（paper 规划），不签交易，不真挪钱。可选：用户贴钱包地址看自己的 LP 仓位 PnL（可选功能，实现 ② 做不完就砍）。

参考：hummingbot 仅作思路参考（策略与回测怎么组织），无代码复用；OctoBot（GPL-3.0）代码未进交付物。demo 用真实池子的真实数据，不编假池子、不编假收益率。

## Screenshots

（实现 ①：端点链待 key 到位后跑通，截图在实现 ③ 补 2–4 张真实运行图。此处不放 mock 图。）

## Attribution

Powered by CoinGecko · Data by Coingecko API。本产品与 CoinGecko 无背书、赞助或关联关系。

## Run the live dashboard (implementation ②, 2026-12-14)

```bash
cp .env.example .env   # put the shared Analyst key in .env (never commit it)
npm run serve          # http://127.0.0.1:5174/
```

The page compares the same pair (SOL/USDC, JUP/SOL) across Raydium / Orca /
Meteora with live reserve, 24h volume, price and trades, and computes fee
income vs impermanent loss for your position size and holding period
(7/30/90d). Data: `tokens/{mint}/pools` + `pools/{pool}/ohlcv/day`, cached
15 minutes, key stays server-side. Fee rate is an editable assumption
(default 0.05%) because pool fee tiers are not in the API response.

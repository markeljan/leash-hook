# UHI11 Hookathon brief

Compiled 2026-11-16 from the submission slides, the Request for Hooks page, the Hook Pages
database (prize winners, newest first), the UHI10 results thread, and your lab repos.

## 1. Deadlines and process (UHI11)

| Item | Date |
|---|---|
| Project idea via intake form | **Nov 16 (today)** |
| Progress Update 1 form | Nov 23 |
| Progress Update 2 form | Nov 30 |
| Final submission form | **Dec 3, 11:59pm PST** |
| Demo Day | after final submission, live panel |

- Team size up to 4. Solo is fine and has won before.
- One hook project per dev/team at final submission. Multiple ideas are fine at the idea stage.
- Use the Project ID from the submission email (HK-UHI11-####) on progress updates. One teammate submits each update.
- Prize pool $15k+ from Uniswap Foundation and Atrium, split across several winners. There is a theme prize track plus a general prize.
- After submitting, the project appears in hooks.atrium.academy. Edits go through team@atrium.academy.

## 2. Gate 1: binary qualifications (miss one and you are not judged)

1. Public GitHub repo (private needs pre-clearance).
2. Demo/explainer video, 5 minutes or less, **no AI voices** (AI voice = score penalty and no Demo Day).
3. A real Uniswap v4 hook, or a direct interface to one.
4. Some code newly written during the Hookathon.
5. README listing partner integrations, or stating "No partner integrations."
6. Returning teams: previously judged code does not count again.
7. No copied workshop/curriculum/past-project code unless credited.
8. Tests **or** a functioning frontend. No tests and no frontend means no prize judging.

Testnet deployment is not mandatory.

## 3. Gate 2: weighted score (0 to 5 per category)

| Weight | Criterion | What it means |
|---|---|---|
| 30% | Original idea | Is the concept new to Uniswap or DeFi |
| 25% | Unique execution | Architecture, integrations, UX |
| 20% | Impact | Value to users, Uniswap, DeFi |
| 15% | Functionality | Works as described, robust, complete |
| 10% | Presentation | Clarity of the video |

Novelty plus execution is 55% of the score. Polish and completeness is only 15%. A new mechanism built cleanly beats a familiar mechanism built perfectly.

Submission gotchas from the slides:
- Submission type: "Uniswap Hook Incubator (UHI)".
- Cohort field: current devs put their current cohort. Alumni put the cohort they graduated from.
- Only tick partner integrations you actually shipped. Planned ones do not count.
- Link the repo at the right branch.
- Video should cover: the problem, how the hook works, how it compares to existing solutions. Most teams use YouTube or Loom.
- Named high-scoring past videos: Hookupasar, modl, Addressing Gas Volatility in DeFi, ShadowBook Hook, VolVantage, MaybeSwap, ParaDex.

## 4. The UHI11 theme: Active Management & Curation

From the Request for Hooks page. The theme prize goes to hooks that let curators and automated
strategies actively manage and rebalance liquidity through hooks, toward "curated, professionally
managed liquidity".

Listed directions:
- **Vault and token-gated hooks**: vault-managed or token-gated hook modules that let LPs opt into whitelisted strategies.
- **Curated LP network hooks**: depositors follow professional managers who direct liquidity on their behalf.
- **Auto-rebalancing hooks**: rebalance positions using offchain signals or oracle triggers.
- **Performance and strategy hooks**: performance fees, backtesting, and strategy migration for curators.

Adjacent requests on the same page worth knowing: JIT rebalancing hook (taught in UHI), rehypothecation
of out-of-range liquidity, smart borrow / leveraged liquidity, LST-aware LP management, auction-managed
AMM, "automated liquidity provisioning to max yield" (Variant), and the Unichain ask for tokenized
strategies / yield-bearing tokens that package AMM liquidity.

Partner tracks listed on the page (confirm which are live for UHI11 on the Sponsor Hooks page):
Reactive Network, Across, Ink, Circle, EigenLayer, Fhenix, Flaunch, Arbitrum Stylus, Unichain, Chainlink, Brevis.

## 5. What has won recently

### UHI10 theme winners (Sustainable Liquidity & MEV Protection, results Sep 2026)

| Hook | Mechanism in one line |
|---|---|
| Hindsight | Every swap posts a refundable 25 bps bond. 15s later (Unichain flashblocks) the pool checks what price did and refunds or forfeits it. Fee decided after the trade. |
| Assay | Prices adverse selection per swap using the signed gap between pool tick and a Chainlink reference. Arb closing the gap and retail widening it pay different rates. |
| Impact Rebated Fees | Refundable deposit, decided 60s later from the pool's own price. Trades that leave the pool mispriced forfeit to LPs. |
| QUEUE | LPs in one position get a rank and fill in order, not pro rata. The front seat absorbs adverse moves first, so a treasury can sit there and pay outside LPs to stand behind it. |
| Walras | Sealed 60s batch auctions, opposing orders net, uniform clearing price solved on chain. Direct swaps revert. |
| Lachesis | Measures each settled swap against an external reference and charges a share of the stale-price advantage to the trade that got it. Proceeds to active LPs. |
| ILAL | Institutional compliance and netting layer. Eligibility via EAS or ZK, only residual imbalance hits v4. |
| HYDRA (alumni) | Replays each swap from block-open price to measure realized deviation, mints a share as permanent liquidity. "On-chain counterfactual execution." |
| Poincaré (alumni) | CUSUM change-point detector. On a confirmed trend, widens the spread only on the side that bleeds LPs. No oracle, no keeper. |
| Markout (alumni) | 24s of price memory used twice: a 3 bps spot lane that escrows a reversion-insurance premium, and an opt-in batch lane. |
| Wick (alumni) | Candle auction. Orders gather, Chainlink VRF picks the close block after the fact, uniform clearing. |
| General prize | AML Hook (behavioral score + sanctions, allow / fee-in-escrow / revert), Orbital (Paradigm's N-dim stableswap as a hook), BondMeBro (refundable collateral on high-impact trades, refunded if price reverts). |

### UHI9 theme winners (Impermanent Loss & Yield Systems)

HyFi (prop-AMM style LP protection, "actual PMF, not sponsor-maxxing"), Orbital, ybAMM (YieldBasis 2x
leverage via one Euler credit account, no reserves in pool), Maestro (am-AMM for concentrated liquidity,
Reactive repositions on Pyth updates), EvenFlow (oracle-free toxicity pricing plus smoothed LP payout),
Unistrata (senior/junior IL tranches priced from realized variance), Mochi Yield (PT/YT parity hook),
IL-aware limit orders (idle order capital earns yield that pays for fill IL), Indemnifi (IL insurance
policies with Reactive claim settlement), EigenAuction (Angstrom-style LVR auction on EigenLayer),
Schizō (split LP into FEE-T and IL-T tokens, Reactive marks IL to market), CrossHedge, Intent LP
(LPs set rules for which swaps touch their liquidity), lambda, Veritas, TokenLaunchHook Studio,
BackStop, Devia.

### Patterns across the two cohorts

1. **One sharp mechanism, stated in one sentence.** Every winner's blurb is a single mechanism with a number in it (25 bps, 15s, 60s, 24s, 2x). Judges reward a crisp "what is new" over a feature list.
2. **Settle after the fact.** Bonds, deposits, and escrows decided later by the pool's own price showed up four times in UHI10. The pool as its own oracle is a strong, repeatable trick.
3. **Oracle-free and keeper-free is a selling point.** Poincaré, EvenFlow, Unistrata, HYDRA all lead with it. When a keeper is needed, Reactive Network is the default replacement and wins its own prize.
4. **Unichain specifics get used, not just mentioned.** Flashblocks (Hindsight, VolVantage), 1s blocks (StableStream JIT recall), native PoolManager addresses.
5. **Serious tests, Foundry, real PoolManager.** Most winners skip the frontend and lean on tests, which the rules allow.
6. **The video is the pitch.** Theme winners at most get a 2-sentence writeup from Atrium. Make the first 30 seconds of the video say the one-line mechanism.
7. **Already done, avoid as a headline:** volatility dynamic fees, gas-price fees, plain limit orders, plain CoW, TWAMM, generic IL insurance, generic Reactive auto-rebalancer, loyalty/volume fee discounts, KYC pools.

## 6. What you already have

From uhi-hook-quests (Foundry 1.7.1, Solidity 0.8.26, real local PoolManager, CI):
- DynamicGasFeeHook (gas-price dynamic fee)
- FixedPriceCurveHook (return-delta custom curve, prefunded inventory, no withdrawal path)
- LimitOrderHook (take-profit triggers, keeper execution)
- SwapAndBridgeRouter (local + Optimism bridge settlement, fork test)

From chart-health-hook: a dynamic-fee hook on Unichain Sepolia that reads its own candle history,
prices sells by the worst zone touched, keeps a decaying per-trader score through trusted routers,
and has a thorough test suite. Deployed and verified.

Reusable for the hookathon: the Foundry setup, the PoolManager test harness, the trusted-router
`msgSender()` pattern, the ring-buffer price history, return-delta accounting. Remember rule 7:
credit anything you lift from the labs, and the judged code must be new.

## 7. Idea candidates for the theme track

Ranked. Each is scored against the 30/25/20/15/10 rubric and sized for three weeks solo.

### A. Non-custodial strategy delegation with an on-chain backtest scoreboard (recommended)

**One line:** LPs keep their positions but lease the *right to move the range* to a strategy
contract, inside guardrails they set, and the hook can replay its own price history to score any
strategy on chain before anyone follows it.

**Mechanism**
- The hook keeps a compact telemetry ring buffer per pool (tick, liquidity, fee growth, timestamp per block or per N blocks). Your chart-health candle buffer is the seed, but write it fresh.
- A strategy is a pure contract: `nextRange(telemetry, currentRange) -> (tickLower, tickUpper, shouldMove)`. Anyone can deploy one and register it.
- An LP delegates a position to a strategy with guardrails: max range width, min width, max moves per day, max tick drift per move, allowed fee tiers. The hook enforces the guardrails on every rebalance, so a malicious or buggy strategy cannot do worse than the guardrails allow.
- Rebalances happen inside `afterSwap` (JIT style, when the strategy says so and the guardrails pass) or via a permissionless `poke`. No keeper required; Reactive Network is an optional partner integration for triggering pokes.
- Performance fee: the hook tracks a counterfactual "did nothing" benchmark for each delegated position (fee growth the original range would have earned, plus value drift) and pays the strategy author a fee only on fees earned *above* that benchmark, with a high-water mark. This is the "performance fees" bullet done honestly.
- Backtest: `score(strategy, pool, fromIdx, toIdx)` replays the ring buffer through the strategy and returns simulated fees-vs-benchmark. Pure view, gas bounded by window length. The leaderboard is derived from this and from live realized performance.
- Strategy migration: one call moves a position from strategy X to Y and resets the high-water mark.

**Why it scores**
- Original (30): on-chain backtesting against the pool's own history and guardrail-bounded delegation have not appeared in the winners list. The closest (ALO Hook, Maestro) are custodial, keeper-driven, single-strategy.
- Execution (25): pure-function strategies, counterfactual benchmark, guardrails enforced in the hook. Reads like HYDRA's "counterfactual" trick applied to management.
- Impact (20): hits all four theme bullets (vault/opt-in, follow managers, auto-rebalance, performance fee + backtest + migration).
- Functionality (15): everything is testable in Foundry with the real PoolManager. Ship two or three reference strategies (trailing range, volatility-width, mean-revert).
- Risks: gas of replay (bound the window, store deltas), benchmark definition must be explainable in 20 seconds, JIT moves inside `afterSwap` need care with reentrancy and unlock context.

**Three-week plan**
- Week 1: telemetry buffer, strategy interface, delegation with guardrails, one strategy, core tests. Progress update 1.
- Week 2: counterfactual benchmark, performance fee with high-water mark, migration, two more strategies, replay/backtest view. Progress update 2.
- Week 3: Reactive poke (optional), Unichain Sepolia deploy, minimal read-only leaderboard page or skip it, video, README.

### B. Curator seat auction with slashable bond

**One line:** curators bid a bond for the right to manage a pool's pooled liquidity for an epoch, earn a cut of fees, and get slashed to LPs if they underperform a passive full-range benchmark.

am-AMM (Maestro, EigenAuction) was about auctioning the *fee/arb* right. This auctions the *management* right. Novel enough, strong theme fit, but custodial (pooled vault), so the "follow a manager" story is weaker than A and the benchmark design is the same hard part. Good fallback if A's replay gas is unworkable, or as a module on top of A.

### C. Token-gated strategy vaults with migration

**One line:** ERC-4626 vault per strategy, token-gated entry, strategy migration in one tx.

Fits the first two theme bullets directly but it is what most of the cohort will build. Low novelty score. Only worth it with a sharp twist (for example, a QUEUE-style ranked exit so late followers absorb the manager's bad moves first).

### D. LST-aware drift manager

**One line:** for stETH/ETH style pools, the hook reads the rebase rate and shifts every delegated range up the curve by the accrued yield so positions stay centered without a rebalance swap.

Small, clean, oracle-free, requested on the EigenLayer list and the Uniswap ecosystem list. Narrow impact. Works well as a *strategy contract* inside A rather than a standalone submission.

## 8. Decision for today's idea form

Submit A as the primary idea. The form allows multiple ideas, so list B as a second. Phrase the
one-liner with concrete numbers (for example "guardrails of max 2 moves per day and max 200 ticks
drift" and "replays the last 512 blocks on chain"), since every winner blurb has one.

## 9. Links

- Winners thread: https://x.com/AtriumAcademy/status/2098444782712586467
- Hook Pages DB: https://atriumacademy.notion.site/12232221b17d4b78a76e5dc6ae9d74d0?v=1135f0444abe80ecbeaa000cabf11ecb
- Request for Hooks: https://atriumacademy.notion.site/atrium-academy-request-for-hooks
- Guidelines slides: https://docs.google.com/presentation/d/1fvYgrzqbPk8MT3-Effo4ICRTCrvNOlottyShTWUOnts/edit
- Labs: https://github.com/markeljan/uhi-hook-quests
- Chart Health Hook: https://github.com/markeljan/chart-health-hook
- Hooks directory: https://hooks.atrium.academy

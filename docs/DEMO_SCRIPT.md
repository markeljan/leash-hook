# Leash — Hookathon Demo Video Script (≤ 4:30)

> **Atrium Binary Gate Reminders**
> - **Hard time limit:** **≤ 5:00** (judges stop watching at 5:00 — target **4:15–4:25**).
> - **Voice rule:** **Record your own human voice — NO AI voices** (AI voices incur score penalties AND disqualify from Demo Day).
> - **Required beats:** (1) Problem you're solving, (2) How your hook works, (3) How it compares to existing solutions, (4) Live demo / code & test walkthrough.
> - **Hosting:** YouTube (unlisted/public) or Loom — verify the link opens in an incognito window before submitting to `tally.so/r/mVNEAE` (deadline: Thu Dec 3, 2026, 11:59pm PT).

---

## Pre-Recording Checklist (2 minutes before recording)

1. Start `cd web && pnpm dev` and open `http://localhost:5173/` (connects straight to **live Unichain Sepolia `1301`** out of the box — `LeashHook` `0xEA3ef1025c43d025d7A151F09a17d563fb025040`, live `LUSD / LETH` pool with `7/512` telemetry obs, live `Backtester.compare()`, and pre-sorted keeperless Positions `#2` & `#3`).
2. Keep two browser tabs ready:
   - Tab 1: `http://localhost:5173/` (1280×800 or 1440×900, 100% zoom).
   - Tab 2: Live Uniscan keeperless auto-rebalance tx [`0x7fadeb70...bff0e`](https://sepolia.uniscan.xyz/tx/0x7fadeb70fd4237f8b3d42ef827e75e7a25cb51abce2c91e51bf733ca8adbff0e) (and verified `LeashHook` `#code` tab).
3. Keep a clean terminal tab ready to run `forge test --match-contract StrategyComparisonDemo -vv` (and optionally `RUN_UNICHAIN_FORK=true forge test --match-contract UnichainSepoliaLive -vv`).

---

## Timed Storyboard (4:20 total)

### [0:00 – 0:35] Hook & Problem Statement (Slides or README top)
- **Visual:** Clean title slide or top of `README.md` showing the 4 rules.
- **Spoken beat (~80 words):**
  > "Hi, I'm Markeljan, and this is **Leash** — built for the UHI11 *Active Management & Curation* track and deployed live on **Unichain Sepolia**.
  >
  > Today, active LP management forces an ugly choice: hand custody to a pooled vault that can swap into MEV and charge flat fees even when it loses to holding — or rebalance manually and miss moves.
  >
  > With Leash, LPs delegate *only* range placement inside six on-chain guardrails, auto-rebalanced inside `afterSwap`, paid only above an exact counterfactual benchmark, and replayable over 512 blocks on-chain."

---

### [0:35 – 1:40] How Leash Works (Architecture Diagram + Quick Code Glance)
- **Visual:** Show the Mermaid architecture diagram in `README.md`, then briefly flash `src/LeashHook.sol` (`_afterSwap`, `_tryAutoRebalance`, `_rebase`, `_chargeFee`) and `src/strategies/VolatilityWidthStrategy.sol`.
- **Spoken beat (~160 words):**
  > "Four Uniswap v4–native mechanics make this work with zero keepers or external oracles:
  >
  > 1. **Pure range strategies.** `IStrategy.nextRange` runs via a `150k`-gas `staticcall` reading only pool telemetry and the LP's guardrails. It never touches funds and never swaps — Leash pulls liquidity, redeploys what existing tokens fund, and keeps any remainder idle.
  > 2. **Keeperless `afterSwap` paired with Unichain's 1-second blocks.** Each new block packs tick, timestamp, and global fee growth into one 248-bit slot in a 512-slot ring. Opted-in positions join a round-robin queue — max 2 moves per swap in `500k`-gas `try/catch` self-calls so buggy or gas-griefing strategies never break swaps or `V4Quoter`. Strategies only see closed blocks (1 second lag on Unichain) and must pass the LP's in-memory TWAP guardrail.
  > 3. **Exact 1-unit sentinel benchmark.** On deposit, Leash leaves a 1-unit sentinel at the starting range so v4 tracks its exact fee growth. On exit or migration, both actual and 'did nothing' balances are valued at closed-block TWAP — paying authors only above price-scaled dust tolerance.
  > 4. **512-block on-chain Backtester.** `Backtester.compare` replays up to 8 strategies through the identical `GuardrailsLib` and TWAP checks alongside live Win/Tie/Loss records."

---

### [1:40 – 2:15] Comparison to Existing Solutions (1 Slide)
- **Visual:** Simple 4-row comparison table slide:

| Dimension | Vault Managers (Arrakis / Gamma / Charm) | Keeper / Auction Hooks | **Leash** |
|---|---|---|---|
| Custody & swap risk | Pooled vault; swap-based vaults expose LPs to MEV | Vault or external keeper triggers | Per-LP isolated salt; **zero-swap redeploy**, LP-owned guardrails |
| Infrastructure | Off-chain keepers & bots | Keepers / external oracles | **Keeperless `afterSwap`** (gas-bounded) + **oracle-free in-memory TWAP** |
| Fee alignment | Flat % of gross fees (even if losing to hold) | Auction / gross fee cut | **Counterfactual 1-unit sentinel** — paid only on excess above holding |
| Pre-deposit trust | Off-chain marketing charts | Off-chain historical claims | **On-chain 512-block `Backtester.compare()`** + live `W/T/L` |

- **Spoken beat (~55 words):**
  > "Compared to pooled vault managers like Arrakis, Gamma, or Charm — and keeper-driven hooks — Leash eliminates swap MEV, removes external keepers and oracles, replaces gross-fee extraction with an exact on-chain counterfactual benchmark, and lets LPs simulate any strategy against their own guardrails on-chain before committing a dollar."

---

### [2:15 – 3:35] Live Demo — `web/` dApp & Uniscan Proofs on Unichain Sepolia (`1301`)
- **Visual:** Screen-share `http://localhost:5173/` connected live to **Unichain Sepolia (`1301`)**, then flash Uniscan tx [`0x7fadeb70...bff0e`](https://sepolia.uniscan.xyz/tx/0x7fadeb70fd4237f8b3d42ef827e75e7a25cb51abce2c91e51bf733ca8adbff0e).
- **Step-by-step live actions:**
  1. **Header, Quick-Verify Strip & Telemetry Chart (~20s):** Point out `Unichain Sepolia 1301`, clickable verified Uniscan contract links, `7/512` observations, live closed-block TWAP, `Auto-Rebalance Queue: 2`, and the SVG telemetry chart (`1-block lag / 1s on Unichain`).
  2. **Strategy Leaderboard & Guardrail Sandbox (~30s):** Point to live on-chain `Backtester.compare()` comparing **HoldStrategy** (`0.00%`), **TrailingRangeStrategy** (`+0.46%` `LEADER`, `[+60, +300]`), and **VolatilityWidthStrategy** (`+0.25%`, widened to `[-180, +300]` from `input.ticks[]`). Drag `maxMovesPerDay` to `0` → show live on-chain rejection counts rising and active PnL collapsing back to `0.00%` — then click **Reset**.
  3. **Live Seeded Positions + Uniscan Proof (~30s):** Show Position `#2` (`TrailingRangeStrategy`, `AUTO-REBALANCE ON`) pre-sorted at the top: Current Range `[+60, +300]` vs Sentinel Benchmark `[-120, +120]`, live TWAP outperformance **`+0.86%`** above benchmark, and estimated 10% author fee. Flash Uniscan tx `0x7fadeb70...bff0e` showing BOTH Positions `#2` and `#3` emitting `Rebalanced` inside a single `afterSwap` transaction (`616k` gas, **zero `poke()` calls**).

---

### [3:35 – 4:20] Verification, TWAP Defense & Wrap-Up (Terminal)
- **Visual:** Switch to terminal and run:
  ```bash
  forge test --match-contract StrategyComparisonDemo -vv
  ```
- **Spoken beat (~100 words):**
  > "Against a real Uniswap v4 `PoolManager`, we ship **91 Foundry tests across 11 suites** — 88 offline plus 3 live Unichain Sepolia fork tests against canonical `V4Quoter` — with **99.1% line coverage and 90.2% branch coverage** across `src/`, and `LeashHook` verified Exact Match on Uniscan at 22,268 bytes.
  >
  > In `StrategyComparisonDemo`, two highlights stand out: on the sharp reversal (`0 → 310 → -310`), fixed-width `TrailingRange` loses and earns **zero** fee while `VolatilityWidthStrategy` widens defensively and finishes ahead; and in our TWAP defense demo, a `+900`-tick flash spike is blocked until sustained while a same-block `+1500` spot attack leaves author fees bit-for-bit identical.
  >
  > Everything is open-source and live on Unichain Sepolia. Thanks for watching!"

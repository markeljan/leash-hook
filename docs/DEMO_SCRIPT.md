# Leash — Hookathon Demo Video Script (≤ 4:30)

> **Atrium Binary Gate Reminders**
> - **Hard time limit:** **≤ 5:00** (judges stop watching at 5:00 — target **4:15–4:25**).
> - **Voice rule:** **Record your own human voice — NO AI voices** (AI voices incur score penalties and disqualify from Demo Day).
> - **Required beats:** (1) Problem you're solving, (2) How your hook works, (3) How it compares to existing solutions, (4) Live demo / code & test walkthrough.
> - **Hosting:** YouTube (unlisted/public) or Loom — verify the link opens in an incognito window before submitting.

---

## Pre-Recording Checklist (2 minutes before recording)

1. Start `cd web && pnpm dev` and open `http://localhost:5173/` (it connects straight to the **live Unichain Sepolia (`1301`)** deployment out of the box — `LeashHook` `0xEA3ef1025c43d025d7A151F09a17d563fb025040`, seeded `LUSD / LETH` pool with live telemetry, closed-block TWAP, and keeperlessly rebalanced Positions `#2` & `#3`!).
2. Optionally keep local `anvil --hardfork cancun` as a backup if testnet RPC is slow.
3. Frame the browser at 1280×800 or 1440×900 (100% zoom), with a clean terminal tab ready to run `forge test --match-contract StrategyComparisonDemo -vv` and a browser tab on Uniscan (`https://sepolia.uniscan.xyz/address/0xEA3ef1025c43d025d7A151F09a17d563fb025040`).

---

## Timed Storyboard (4:20 total)

### [0:00 – 0:35] Hook & Problem Statement (Slides or README top)
- **Visual:** Clean title slide or top of `README.md` showing the 4 rules.
- **Spoken beat (~80 words):**
  > "Hi, I'm Markeljan, and this is **Leash** — a Uniswap v4 hook for zero-swap, keeperless, oracle-free LP strategy delegation.
  >
  > Today, active LP management forces an ugly choice: hand custody to a pooled vault that can swap into sandwiches and charge flat fees even when it loses to holding — or rebalance manually and miss moves.
  >
  > With Leash, LPs lease *only* range placement inside six on-chain guardrails, auto-rebalanced in `afterSwap`, paid only above an exact counterfactual benchmark, and replayable over 512 blocks on-chain."

---

### [0:35 – 1:45] How Leash Works (Architecture Diagram + Quick Code Glance)
- **Visual:** Show the Mermaid architecture diagram in `README.md`, then briefly flash `src/LeashHook.sol` (`_afterSwap`, `_tryAutoRebalance`, `_rebase`, `_chargeFee`) and `src/strategies/VolatilityWidthStrategy.sol`.
- **Spoken beat (~165 words):**
  > "Four Uniswap v4–native mechanics make this work without keepers or external oracles:
  >
  > 1. **Pure range functions.** `IStrategy.nextRange` runs via a `150k`-gas `staticcall` using only recorded telemetry and the LP's guardrails. It never touches funds and never swaps — Leash pulls liquidity, re-adds what existing tokens fund, and keeps any remainder idle for the LP.
  > 2. **Gas-bounded keeperless `afterSwap` with 1-block lag.** Each new block packs tick, timestamp, and global fee growth into one 248-bit slot in a 512-slot ring. Opted-in positions join a round-robin queue — max 2 moves per swap, isolated in a `500k`-gas `try/catch` self-call — so buggy or gas-griefing strategies never revert a swap or `V4Quoter`. Strategies only see closed blocks and must pass the LP's in-memory TWAP deviation check.
  > 3. **Exact 1-unit sentinel benchmark.** On deposit, Leash reserves a 1-unit sentinel at the starting range so v4 tracks its fee growth forever. On exit or migration, both actual and 'did nothing' balances are valued at closed-block TWAP; authors earn a fee only above a price-scaled dust band.
  > 4. **512-block on-chain Backtester.** `Backtester.compare` replays up to 8 strategies through the exact same `GuardrailsLib`, TWAP check, and live Win/Tie/Loss record."

---

### [1:45 – 2:20] Comparison to Existing Solutions (1 Slide)
- **Visual:** Simple 4-row comparison table slide:

| Dimension | Vault Managers (Arrakis / Gamma / Charm) | Keeper / Auction Hooks | **Leash** |
|---|---|---|---|
| Custody & swap risk | Pooled vault; swap-based vaults expose LPs to MEV | Vault or external keeper triggers | Per-LP isolated salt; **zero-swap redeploy**, LP-owned guardrails |
| Infrastructure | Off-chain keepers & bots | Keepers / external oracles | **Keeperless `afterSwap`** (gas-bounded) + **oracle-free in-memory TWAP** |
| Fee alignment | Flat % of gross fees (even if losing to hold) | Auction / gross fee cut | **Counterfactual 1-unit sentinel** — paid only on excess above holding |
| Pre-deposit trust | Off-chain marketing charts | Off-chain historical claims | **On-chain 512-block `Backtester.compare()`** + live `W/T/L` |

- **Spoken beat (~55 words):**
  > "Compared to pooled vault managers like Arrakis, Gamma, or Charm — and keeper-driven hooks — Leash eliminates swap MEV, eliminates external keepers and oracles, replaces gross-fee extraction with an exact on-chain counterfactual benchmark, and lets any LP simulate any strategy against their own guardrails on-chain before depositing a dollar."

---

### [2:20 – 3:40] Live Demo — Interactive `web/` dApp on Unichain Sepolia (`1301`)
- **Visual:** Screen-share `http://localhost:5173/` connected live to **Unichain Sepolia (Chain ID `1301`)**.
- **Step-by-step live actions:**
  1. **Header & Telemetry Chart (~20s):** Point out `Unichain Sepolia 1301`, the live pool tick, closed-block in-memory TWAP (`+253`), ring-buffer observation count (`7/512`), `Auto-Rebalance Queue: 2`, and the SVG chart overlaying the TWAP line and active range band.
  2. **Strategy Leaderboard & Guardrail Sandbox (~30s):** Point to live on-chain `Backtester.compare()` comparing **HoldStrategy** (`0.00%` control), **TrailingRangeStrategy** (`+0.46%`, trailed to `[+60, +300]`), and **VolatilityWidthStrategy** (`+0.25%`, widened to `[-180, +300]` from `input.ticks[]`). Drag `maxMovesPerDay` to `0` → show live on-chain rejection counts rising and active PnL collapsing straight back to `0.00%` — then click **Reset**.
  3. **Live Position Inspection (~30s):** Inspect live Unichain Sepolia Position `#2` (`TrailingRangeStrategy`, `AUTO-REBALANCE ON`) — point out Current Range `[+60, +300]` vs. Sentinel Benchmark `[-120, +120]`, live TWAP outperformance (`+0.86%` above benchmark), and estimated 10% author fee — all rebalanced inside `afterSwap` on Unichain Sepolia with **zero keeper calls**. *(Optionally trigger 1 live demo swap or show the Deposit form with the keeperless toggle.)*

---

### [3:40 – 4:20] Verification & Wrap-Up (Terminal)
- **Visual:** Switch to terminal and run:
  ```bash
  forge test --match-contract StrategyComparisonDemo -vv
  ```
- **Spoken beat (~95 words):**
  > "Against a real Uniswap v4 `PoolManager`, we ship 82 Foundry tests across 9 suites with 99.1% line coverage and 90.2% branch coverage across `src/`.
  >
  > Look at the sharp reversal (`0 → 310 → -310`): fixed-width `TrailingRange` gets whipsawed, loses to its sentinel benchmark, and earns **zero** fee — while `VolatilityWidthStrategy` reads the swing in `StrategyInput.ticks`, widens defensively, and still slightly outperforms.
  >
  > We also prove exact `V4Quoter` compatibility even with reverting and gas-griefing strategies in the queue, plus 256 stateful invariant runs (128,000 calls) verifying solvency, guardrail sovereignty, and zero spot-price impact.
  >
  > Everything is open-source, live on Unichain Sepolia at `0xEA3ef...5040`, and reproducible locally in minutes. Thanks for watching!"

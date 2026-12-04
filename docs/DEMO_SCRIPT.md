# Leash — Hookathon Demo Video Script (≤ 4:30)

> **Atrium Binary Gate Reminders**
> - **Hard time limit:** **≤ 5:00** (judges stop watching at 5:00 — target **4:15 – 4:25**).
> - **Voice rule:** **Record your own human voice — NO AI voices** (AI voices incur score penalties and disqualify from Demo Day).
> - **Required beats:** (1) Problem you're solving, (2) How your hook works, (3) How it compares to existing solutions, (4) Live demo + code/test walkthrough.
> - **Hosting:** YouTube (Unlisted/Public) or Loom — verify the share link plays cleanly in a logged-out incognito window before submitting to `tally.so/r/mVNEAE` (deadline: Thu Dec 3, 2026, 11:59pm PT).

---

## Pre-Recording Setup (1920×1080 Full Screen + Bottom-Right Webcam PiP)

Keep **3 browser tabs** (bookmarks bar hidden, 100% zoom) + **1 clean terminal**:

1. **Tab 1 (`Cmd+1`) — Presentation Deck:** Open `/slides.html#1` on the live Vercel deployment (or `http://localhost:5173/slides.html#1` locally).
   - Keyboard: `←` / `→` / `Space` to navigate, `F` fullscreen, `G` to toggle the rehearsal **260×180px bottom-right webcam PiP safe-zone guide** (turn OFF before recording).
   - Matching standalone diagrams are in `web/public/graphics/` (`architecture.svg`, `sentinel-fee.svg`, `guardrails-flow.svg`).
2. **Tab 2 (`Cmd+2`) — Live Production dApp:** Open the live production dApp (`https://leash.fi/` or local `http://localhost:5173/`).
   - Supports **dual-network switching** between **Unichain Mainnet (`130`)** and **Unichain Sepolia (`1301`)** in both read-only and wallet-connected modes, with zero `eth_getLogs` calls.
3. **Tab 3 (`Cmd+3`) — Verified Uniscan Proof:** Open the live keeperless auto-rebalance transaction ([Mainnet `0x8b582cae...94daef`](https://uniscan.xyz/tx/0x8b582cae3e521217d382149715a81387773b8e7a3fbb8f07d97878ebd594daef) or [Sepolia `0x7fadeb70...bff0e`](https://sepolia.uniscan.xyz/tx/0x7fadeb70fd4237f8b3d42ef827e75e7a25cb51abce2c91e51bf733ca8adbff0e)) with the `Rebalanced` event logs visible.
4. **Terminal (`Cmd+Tab`):** In repo root, warm the Foundry cache once, `clear`, and pre-type (do not execute yet):
   ```bash
   forge test --match-contract StrategyComparisonDemo -vv
   ```

---

## Timed Storyboard (~4:18 Total · ~590 Spoken Words)

### `[0:00 – 0:22]` Slide 1 — Title & Thesis
- **Visual:** `slides.html#1` (*Leash — Lease range selection, never custody* + 4 core pillars).
- **Spoken:**
  > "Hi, I'm Markeljan, and this is **Leash** — built for the UHI11 Active Management and Curation track, live on Unichain.
  >
  > Leash lets Uniswap v4 LPs delegate *only* range selection — never custody, never swaps — bounded by six on-chain guardrails, auto-rebalanced inside `afterSwap`, and paid solely above holding."

### `[0:22 – 0:50]` Slide 2 — The Broken LP Trade-Off & Comparison
- **Visual:** `slides.html#2` (4-row comparison ledger: Pooled Vaults [Arrakis / Gamma / Charm] vs Manual LP & Keeper Hooks vs **Leash**).
- **Spoken:**
  > "Today, active LPing forces a broken choice.
  >
  > You either hand custody to a pooled vault — like Arrakis, Gamma, or Charm — that swaps into MEV, relies on off-chain keepers, and charges flat fees even when it loses to holding.
  >
  > Or you rebalance manually and fall out of range.
  >
  > Leash solves all four inside Uniswap v4: isolated custody, zero-swap redeploys, keeperless execution, and verifiable on-chain replay."

### `[0:50 – 1:24]` Slide 3 — Execution Architecture & 6 Single-Slot Guardrails
- **Visual:** `slides.html#3` (Inline SVG architecture flow: Swapper/V4Quoter → `PoolManager` → `LeashHook._afterSwap` → `GuardrailsLib` → `IStrategy.nextRange` 150k staticcall → zero-swap `modifyLiquidity` + `Backtester.compare()`).
- **Spoken:**
  > "Here's how it works.
  >
  > A strategy is just a pure view contract. The hook calls `nextRange` via a `150k`-gas `staticcall`, returning only move, lower tick, and upper tick.
  >
  > It never holds tokens and never swaps. Leash pulls liquidity inside `PoolManager`, redeploys whatever existing tokens fund, and keeps any remainder idle.
  >
  > Every move must pass six LP-owned guardrails packed into one `128`-bit slot: min and max width, max drift, daily cap, minimum deployed share, and closed-block TWAP deviation."

### `[1:24 – 1:56]` Slide 4 — 1-Unit Sentinel Counterfactual Fee & Closed-Block TWAP
- **Visual:** `slides.html#4` (Inline SVG counterfactual split: Track A Active Position vs Track B 1-Unit Sentinel under `keccak256("leash.bench", id)` → Closed-block in-memory TWAP valuation → Win / Tie / Loss fee gate).
- **Spoken:**
  > "Next, fee alignment without external oracles.
  >
  > Uniswap v4 tracks a range's fee growth only while its ticks stay initialized. So on deposit or migration, Leash leaves a **1-unit sentinel** at the LP's starting range under its own salt.
  >
  > On exit, Leash compares actual balances against that exact 'did nothing' counterfactual — valuing both at closed-block in-memory TWAP, never manipulable spot price.
  >
  > Authors earn a fee only above a price-scaled dust band. Underperform or tie? Zero fee."

### `[1:56 – 2:24]` Slide 5 — Keeperless Auto-Rebalance on Unichain 1s Blocks
- **Visual:** `slides.html#5` (Inline SVG timeline: Block `N` 248-bit telemetry write & anti-sandwich skip → `1.0s` Unichain block → Block `N+1` `500k`-gas `try/catch` round-robin max 2/swap + `V4Quoter` safety & gas table).
- **Spoken:**
  > "And there are zero external keepers.
  >
  > Each new block packs tick, timestamp, and global fee growth into one `248`-bit slot in a `512`-block ring.
  >
  > Strategies only see closed blocks — blocking same-block sandwiching — pairing naturally with Unichain's 1-second blocks.
  >
  > One second later, organic swaps run up to two opted-in rebalances inside `500k`-gas `try/catch` self-calls. Even a reverting or gas-griefing strategy can never break swaps or `V4Quoter`."

### `[2:24 – 2:30]` Slide 6 — Live Demo Transition
- **Visual:** `slides.html#6` → Switch to **Tab 2** (`Cmd+2`, Live Production dApp).
- **Spoken:**
  > "Now let's walk through the live deployment and on-chain backtester on Unichain."

### `[2:30 – 3:35]` Live Walkthrough — Production dApp & Verified Uniscan Proof
- **Visual:** **Tab 2** (Live dApp on Unichain) → **Tab 3** (Uniscan Verified Rebalance Tx).
- **Actions & Spoken:**
  1. **Overview (`2:30 – 2:48`, `leash.fi`):** Show the network pill (Network settings holds the Mainnet / Sepolia switcher), the pool card with price now, closed-block TWAP, price readings (`/512`), the auto-rebalance queue and the price chart, then the contracts card with its verified Uniscan links.
     > "Here's our live production app connected to Unichain, with a dual Mainnet and Sepolia switcher, zero `eth_getLogs` polling, and direct links to verified Uniscan contracts. Up top: live spot tick, closed-block TWAP, recorded observations, and the auto-rebalance queue."
  2. **512-Block Backtester & Kill-Switch Sandbox (`2:48 – 3:14`, `leash.fi/compare`):** Open **Compare** (`Backtester.compare()` for Hold, TrailingRange, VolatilityWidth). Under **Your rules**, set **Moves per day** (`maxMovesPerDay`) to `0`, pause 2 seconds as on-chain replay rejects moves and collapses active PnL to `0.00%`, then click **Reset to defaults**.
     > "Below, `Backtester.compare` replays real pool history on-chain through the identical `GuardrailsLib` and TWAP checks — comparing Hold, Trailing Range, and history-aware Volatility Width. Watch what happens when I set `maxMovesPerDay` to zero — an instant LP kill-switch. Live on-chain replay immediately rejects moves and active PnL collapses to zero. Reset restores the edge."
  3. **Live Seeded Positions & Uniscan Proof (`3:14 – 3:35`, `leash.fi/positions`):** Open **My positions** (live seeded positions sorted by outperformance over the 1-unit sentinel, read-only without a wallet), then press `Cmd+3` to show the live Uniscan `afterSwap` rebalance transaction emitting `Rebalanced` events with zero `poke()` calls.
     > "Below are live positions sorted by excess over their 1-unit sentinel — showing active range versus sentinel range, live TWAP outperformance, and the `10%` excess-only author fee. On Uniscan, one organic swap transaction emits `Rebalanced` events inside `afterSwap` — zero `poke()` calls, zero keepers, and all five core contracts verified Exact Match."

### `[3:35 – 4:05]` Terminal (`StrategyComparisonDemo`) + Slide 7 Proof Summary
- **Visual:** `Cmd+Tab` to Terminal → press `Enter` on `forge test --match-contract StrategyComparisonDemo -vv` → `Cmd+Tab` back to Browser (`Cmd+1`) → **Slide 7**.
- **Spoken:**
  > "In the terminal, let's run `StrategyComparisonDemo` against a real `PoolManager`. Two highlights: on a sharp reversal, Trailing loses and pays zero fee while Volatility Width widens defensively and finishes ahead. And in our TWAP defense test, a `+900`-tick flash spike is blocked, while a same-block `+1500` spot attack leaves author fees bit-for-bit identical.
  >
  > In total: **94 Foundry tests** across 12 suites, **99.07% line** and **90.24% branch** coverage, 256 invariant runs, and `LeashHook` verified at `22,268` bytes."

### `[4:05 – 4:18]` Slide 8 — Closing & Links
- **Visual:** `slides.html#8` (GitHub, Live Production dApp URL, Uniscan Verified Contracts, Unichain Partner Track).
- **Spoken:**
  > "Leash brings zero-swap, keeperless, oracle-free LP curation natively to Uniswap v4 and Unichain. Everything is open-source and live today — thanks for watching."

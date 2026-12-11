<p align="center">
  <a href="https://leash.fi">
    <img src="web/public/og.png" alt="Leash — Your liquidity, on a leash." width="820" />
  </a>
</p>

<h1 align="center">Leash Protocol</h1>

<p align="center">
  <strong>Hand off your range. Keep your tokens.</strong><br />
  Zero-swap, keeperless, oracle-free LP strategy delegation natively on <strong>Uniswap v4</strong> &amp; <strong>Unichain</strong>.
</p>

<p align="center">
  <a href="https://leash.fi"><strong>Live App (leash.fi)</strong></a>
  &nbsp;·&nbsp;
  <a href="https://www.youtube.com/live/hFjGluh88Sg?t=828s"><strong>Watch UHI11 Live Demo Day</strong></a>
  &nbsp;·&nbsp;
  <a href="https://leash.fi/slides.html"><strong>Interactive Slide Deck</strong></a>
  &nbsp;·&nbsp;
  <a href="https://sepolia.uniscan.xyz/address/0xEA3ef1025c43d025d7A151F09a17d563fb025040#code"><strong>Verified Hook (Uniscan)</strong></a>
</p>

---

**Leash** is a Uniswap v4 protocol where liquidity providers keep custody of their positions inside `PoolManager`, delegate **only** price-range selection to read-only strategies bounded by six on-chain guardrails, rebalance **without swaps or keeper bots** inside `afterSwap`, and pay strategy authors **only when they beat an on-chain "did nothing" benchmark** priced at closed-block TWAP.

- **Protocol:** **Leash** · **Core Hook:** [`LeashHook.sol`](src/LeashHook.sol) · **Web App & Deck:** [`https://leash.fi`](https://leash.fi) & [`https://leash.fi/slides.html`](https://leash.fi/slides.html)
- **Live Network:** **Unichain Sepolia (`1301`)** — all 5 core contracts (`LeashHook`, `Backtester`, `HoldStrategy`, `TrailingRangeStrategy`, `VolatilityWidthStrategy`) are **Uniscan Exact Match + Sourcify v2 + Blockscout verified** against canonical Uniswap v4 `PoolManager`, with a live `LUSD / LETH` pool actively rebalancing inside `afterSwap`. *(Unichain Mainnet `130` deployment scripts and fork tests are dry-run verified and ready to broadcast.)*

---

## Uniswap Hook Incubator (UHI11) & Demo Day

Leash was built during **[Atrium Academy](https://atrium.academy)'s Uniswap Hook Incubator (UHI11)** under the **Active Management & Curation** theme (*Auto-Rebalancing Hooks* & *Performance and Strategy Hooks* — Submission **`HK-UHI11-1286`**) and selected to present live at **UHI11 Demo Day**.

| Artifact | Link / Evidence |
|---|---|
| **Live Demo Day Presentation** | **[Watch Mark's live 5-minute demo on YouTube (`t=828s`)](https://www.youtube.com/live/hFjGluh88Sg?t=828s)** |
| **Live Production Web App** | [`https://leash.fi`](https://leash.fi) *(read-only out of the box, zero `eth_getLogs`, Unichain Sepolia `1301`)* |
| **8-Slide Presentation Deck** | [`https://leash.fi/slides.html`](https://leash.fi/slides.html) *(live deck & spotlights)* |
| **Live Architecture Diagrams** | [`architecture.svg`](https://leash.fi/graphics/architecture.svg) · [`guardrails-flow.svg`](https://leash.fi/graphics/guardrails-flow.svg) · [`sentinel-fee.svg`](https://leash.fi/graphics/sentinel-fee.svg) |
| **Submission Docs** | [`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md) · [`docs/SUBMISSION_CHECKLIST.md`](docs/SUBMISSION_CHECKLIST.md) |
| **Engineering Verification** | **94 Foundry tests** across 12 suites (**99.07% line / 90.24% branch** coverage, 256 invariant runs / 128k calls), **1,084 web tests** across 47 Vitest files, `LeashHook` `22,268 B / 24,576 B` EIP-170 |

---

## Why Leash?

Liquidity providers on concentrated liquidity AMMs usually face a bad trade-off:

| Dimension | Vault Managers (Arrakis / Gamma / Charm) | Do It Yourself (Manual LP) | **Leash** |
|---|---|---|---|
| **Custody & swap risk** | Pooled vault holds tokens; swap-based rebalances leak MEV | You keep custody, but price walks out of range (`$0` earned) | Per-LP isolated salt in `PoolManager`; **zero-swap redeploy**, LP-owned guardrails |
| **Infrastructure** | Off-chain keeper bots & external triggers | Manual chart babysitting | **Keeperless `afterSwap`** (gas-bounded) + **oracle-free in-memory TWAP** |
| **Fee alignment** | Flat % cut of gross fees (even when losing vs holding) | No delegation | **1-unit sentinel benchmark** — author paid only on excess above holding (`0` fee on tie/loss) |
| **Pre-deposit trust** | Off-chain marketing charts | Guesswork | **On-chain 512-block `Backtester.compare()`** + live `W/T/L` scorecards |

---

## How the Hook Works

### The Idea in Four Rules

1. **A strategy can only suggest a range.** [`IStrategy.nextRange(input)`](src/interfaces/IStrategy.sol) returns `(move, tickLower, tickUpper)`. It holds zero funds, has zero approvals, is called via a `150k`-gas `staticcall`, and cannot touch tokens.
2. **Your six guardrails decide what passes.** Every proposed move must pass width bounds, maximum centre drift, moves per UTC day (including `0` as an instant kill-switch), minimum share of capital deployed, and maximum closed-block TWAP deviation — enforced identically live and in replay.
3. **Moves never swap — and can run keeperlessly inside `afterSwap`.** Liquidity is pulled and re-placed across ticks without trading `token0` for `token1`. Opted-in positions join a bounded round-robin queue per pool (`MAX_AUTO_REBALANCES_PER_SWAP = 2`), isolated in a `500k`-gas `try/catch` self-call so a buggy or gas-griefing strategy can never revert a swap or `V4Quoter` quote. Permissionless `poke(id)` stays available as a fallback.
4. **Authors are paid only above a "did nothing" benchmark, valued at TWAP.** A `1`-unit sentinel left in the LP's starting range inside `PoolManager` keeps counterfactual fee growth alive on-chain. On exit or migration, both actual and benchmark positions are valued at the closed-block telemetry TWAP price, and the author earns `perfFeeBps` (capped at `20%`) only on excess above price-scaled dust tolerance. Tie or lose = **`$0` fee**.

### Architecture

Built natively for Uniswap v4: `afterSwap` writes a single-slot telemetry observation and runs bounded keeperless rebalances inside the already-unlocked `PoolManager`, while per-LP salt isolation and the 1-unit sentinel benchmark live directly inside `PoolManager` with zero wrapper vaults or external keepers.

```mermaid
flowchart LR
    LP["LP / User (leash.fi)"]
    Swapper["Any Swapper / V4Quoter"]
    PM["Uniswap v4 PoolManager"]
    Hook["LeashHook (BaseHook)"]
    Tel["Telemetry Ring (512 slots, 1 slot/obs + in-memory TWAP)"]
    Queue["Opt-in Auto-Rebalance Queue (round-robin, cap 2/swap)"]
    Strats["IStrategy: Hold / TrailingRange / VolatilityWidth"]
    Lens["Backtester.compare() (on-chain replay + live W/T/L)"]

    LP -->|"deposit(..., autoRebalance), setGuardrails, migrate, withdraw"| Hook
    Swapper -->|"swap / quoteExactInputSingle"| PM
    PM -->|"afterSwap (unlocked context)"| Hook
    Hook -->|"write obs (tick, fg0, fg1, ts)"| Tel
    Hook -->|"try this._tryAutoRebalance{gas: 500k}(id)"| Queue
    Queue -->|"staticcall{gas: 150k} nextRange(StrategyInput)"| Strats
    Queue -->|"no-swap modifyLiquidity + settle"| PM
    LP -->|"read-only Leaderboard & Guardrail Sandbox"| Lens
    Lens -->|"observe + strategies()"| Hook
    Lens -->|"replay same GuardrailsLib + TWAP"| Strats
```

*(Standalone SVG diagrams: [`web/public/graphics/architecture.svg`](web/public/graphics/architecture.svg) · [`guardrails-flow.svg`](web/public/graphics/guardrails-flow.svg) · [`sentinel-fee.svg`](web/public/graphics/sentinel-fee.svg))*

<details>
<summary><strong>Deep Dive: Telemetry &amp; Oracle-Free TWAP, 6 Single-Slot Guardrails, 1-Unit Sentinel &amp; Backtester</strong></summary>

#### Telemetry & In-Memory TWAP ([`Telemetry.sol`](src/libraries/Telemetry.sol))
`afterSwap` writes at most one observation per block timestamp into a 512-slot ring: timestamp, tick, and both global fee-growth accumulators, packed into **one storage slot** (`248` bits).
- **1-block anti-sandwich lag:** Both `poke(id)` and keeperless `_afterSwap` skip any observation written in the current `block.timestamp`. A swap in block `N` can never steer a move in block `N`; the next organic swap in block `N+1` (**1 second later on Unichain**) confirms it as a closed block.
- **Zero-extra-storage TWAP:** `Telemetry.twapTick` computes the time-weighted average tick over the closed `LOOKBACK = 8` window directly in memory, powering both `maxTwapDeviation` and `valuationSqrtPriceX96`.

#### Guardrails ([`LeashTypes.sol`](src/types/LeashTypes.sol) & [`GuardrailsLib.sol`](src/libraries/GuardrailsLib.sol))
All six fields pack into **128 bits** (one storage slot):

| Field | Meaning |
|---|---|
| `minWidth`, `maxWidth` | Narrowest and widest allowed range, in ticks |
| `maxDrift` | Largest shift of the range centre in one move, in ticks |
| `maxMovesPerDay` | Moves allowed per UTC day (`0` acts as an instant kill-switch) |
| `minDeployedBps` | Minimum share of position value that must remain deployed after a move |
| `maxTwapDeviation` | Maximum `\|decisionTick - twapTick\|` allowed for a move (`0` disables) |

#### The 1-Unit Sentinel Benchmark ([`LeashHook.sol`](src/LeashHook.sol) & [`RangeMath.sol`](src/libraries/RangeMath.sol))
Uniswap v4 tracks fee growth only while a range's boundary ticks remain initialized. On `deposit` and `migrate`, Leash reserves `SENTINEL = 1` unit of liquidity at the LP's starting range under a dedicated salt (`keccak256(abi.encode("leash.bench", id))`) and records `benchLiquidity = liquidity + SENTINEL` so wide ranges and decimal-mismatched pools never underflow. On `withdraw` or `migrate`, Leash computes:
- starting liquidity amounts at current price + exact accrued fees of the original range + starting idle balance,
- values both actual and benchmark pairs at closed-block TWAP (`valuationSqrtPriceX96`),
- credits `perfFeeBps` of `(actual - bench)` pro rata only when exceeding price-scaled dust tolerance (`3` wei `token0` + `4` wei `token1` at TWAP; ties within tolerance log **`0` fee**).

#### On-Chain Backtester & Reference Strategies ([`Backtester.sol`](src/lens/Backtester.sol))
- `Backtester.run(...)` replays up to `512` recorded observations using the exact same [`StrategyInputLib`](src/libraries/StrategyInputLib.sol), [`GuardrailsLib`](src/libraries/GuardrailsLib.sol), `150k` strategy gas cap, and zero-swap math as `LeashHook`.
- `Backtester.compare(...)` evaluates up to `8` candidates against one shared benchmark alongside each strategy's registered fee and live on-chain `wins / ties / losses` record.

| Strategy | Behavior | Uses `input.ticks[]` history? |
|---|---|---|
| [`HoldStrategy`](src/strategies/HoldStrategy.sol) | Never moves (`0%` fee control group) | No |
| [`TrailingRangeStrategy`](src/strategies/TrailingRangeStrategy.sol) | Slides a fixed-width range adjacent to price on the fundable zero-swap side when price exits | No |
| [`VolatilityWidthStrategy`](src/strategies/VolatilityWidthStrategy.sol) | Computes realised tick volatility from `StrategyInput.ticks[]`: widens toward `maxWidth` on sharp moves and tightens toward `minWidth` in calm markets | **Yes** |

</details>

---

## The Web App ([`https://leash.fi`](https://leash.fi))

The production frontend (`web/`, React 19 + Vite 8 + TypeScript 7 + wagmi 3 / viem 2 + Privy external wallet connect) works **read-only out of the box** with zero `eth_getLogs` calls and defaults to Light Mode (with a header theme switcher):

| Route | What You Can Try Live |
|---|---|
| **[Overview (`/`)](https://leash.fi/)** | Live Unichain Sepolia pool price, closed-block TWAP, auto-rebalance queue length, active positions, and verified contract links |
| **[Compare (`/compare`)](https://leash.fi/compare)** | Live on-chain `Backtester.compare()` over real pool blocks — drag **Moves per day = `0`** to trigger the instant kill-switch (`0.00%` PnL), then click **Reset to defaults** |
| **[Open a position (`/deposit`)](https://leash.fi/deposit)** | Interactive **Visual Range Builder** over pool history, live USD guardrail diagrams, presets (`Demo balanced`, `Tight concentration`, `Volatility adaptive`, `Strict guardrails`), and Autopilot toggle |
| **[My positions (`/positions`)](https://leash.fi/positions)** | Inspect live **Position #2 (`TrailingRange`)** side-by-side against its 1-unit sentinel benchmark (`+0.86%` ahead with real author fee), edit guardrails, pause autopilot, switch strategies, withdraw, or claim strategy author fees |
| **[Testnet tools (`/testnet`)](https://leash.fi/testnet)** | Mint `1,000 LUSD` & `1,000 LETH` from the free faucet and send swaps across two 1s blocks to watch keeperless `_afterSwap` rebalancing happen live |
| **[Slide Deck (`/slides.html`)](https://leash.fi/slides.html)** | The 8-slide UHI11 Demo Day presentation deck (keyboard navigable, `#N/highlight` spotlight links) |

---

## Real Unichain Pool Replays (Honest Benchmarks)

In addition to live Sepolia testing, we archived real hourly data for two actual Uniswap v4 positions on **Unichain Mainnet** and replayed them at exact starting size, net of all fees (featured on Slide 7):

| Pool & Real Position | Market Move | Holding | Modeled Vault (swap + 10% gross fee) | **Leash** | Author Fee & Takeaway |
|---|---|---:|---:|---:|---|
| **ETH / USD₮0 `0.05%`** ([#2489257](https://app.uniswap.org/positions/v4/unichain/2489257), `$222.21` start, 397h) | `-12.83%` drop | `-11.43%` | `-9.31%` (`$0.40` fee) | **`-6.99%`** (`VolatilityWidth`) | **`$1.09` fee** — Leash finished **`+4.44 pts`** ahead of holding & `+2.32 pts` ahead of the vault |
| **HYPE / USDC `0.05%`** ([#2486906](https://app.uniswap.org/positions/v4/unichain/2486906), `$112.26` start, 360h) | `-2.04%` whipsaw | **`+8.05%`** | `+1.90%` (`$1.25` fee) | **`+4.95%`** (`TrailingRange`) | **`$0.00` fee** — Leash trailed holding, so the author earned nothing; the modeled vault did worse and still charged `$1.25` |

---

## Live Unichain Sepolia Deployment (`1301`)

Deployed against Unichain Sepolia's canonical Uniswap v4 `PoolManager` via `CREATE2_FACTORY` (`0x4e59b44847b379578588920cA78FbF26c0B4956C`) with a seeded `LUSD / LETH` (`0.30%`, `tickSpacing 60`) pool (`PoolId`: `0x432f23a4af68e1fef78b175c6a7086dcaf71d93a056c6b72d50751dba224d329`, manifest in [`deployments/1301.json`](deployments/1301.json)).

| Contract / Asset | Unichain Sepolia Address | Source Verification |
|---|---|---|
| Canonical `PoolManager` | `0x00B036B58a818B1BC34d502D3fE730Db729e62AC` | [Uniscan](https://sepolia.uniscan.xyz/address/0x00B036B58a818B1BC34d502D3fE730Db729e62AC) |
| Canonical `V4Quoter` | `0x572B9cDBcd8c2b8F3Fe849B9d250F35284455d7f` | [Uniscan](https://sepolia.uniscan.xyz/address/0x572B9cDBcd8c2b8F3Fe849B9d250F35284455d7f) |
| **`LeashHook`** | `0xEA3ef1025c43d025d7A151F09a17d563fb025040` | [Uniscan Exact Match](https://sepolia.uniscan.xyz/address/0xEA3ef1025c43d025d7A151F09a17d563fb025040#code) · [Blockscout](https://unichain-sepolia.blockscout.com/address/0xEA3ef1025c43d025d7A151F09a17d563fb025040#code) · [Sourcify](https://repo.sourcify.dev/1301/0xEA3ef1025c43d025d7A151F09a17d563fb025040) |
| **`Backtester`** | `0xFC9B8817101fbb681138fC2441076195d9078Ac8` | [Uniscan Exact Match](https://sepolia.uniscan.xyz/address/0xFC9B8817101fbb681138fC2441076195d9078Ac8#code) · [Blockscout](https://unichain-sepolia.blockscout.com/address/0xFC9B8817101fbb681138fC2441076195d9078Ac8#code) · [Sourcify](https://repo.sourcify.dev/1301/0xFC9B8817101fbb681138fC2441076195d9078Ac8) |
| **`HoldStrategy`** | `0xA58649669F6cD27ba7c61e77d2Fcf799388eee51` | [Uniscan Exact Match](https://sepolia.uniscan.xyz/address/0xA58649669F6cD27ba7c61e77d2Fcf799388eee51#code) · [Sourcify](https://repo.sourcify.dev/1301/0xA58649669F6cD27ba7c61e77d2Fcf799388eee51) |
| **`TrailingRangeStrategy`** | `0x1F5F020AB5ac2DE55e568cc992d0Cd356607ed54` | [Uniscan Exact Match](https://sepolia.uniscan.xyz/address/0x1F5F020AB5ac2DE55e568cc992d0Cd356607ed54#code) · [Sourcify](https://repo.sourcify.dev/1301/0x1F5F020AB5ac2DE55e568cc992d0Cd356607ed54) |
| **`VolatilityWidthStrategy`** | `0x437C175A9165f305e9302E9c9Aa79D22e6D8b21A` | [Uniscan Exact Match](https://sepolia.uniscan.xyz/address/0x437C175A9165f305e9302E9c9Aa79D22e6D8b21A#code) · [Sourcify](https://repo.sourcify.dev/1301/0x437C175A9165f305e9302E9c9Aa79D22e6D8b21A) |
| `DemoPoolRouter` | `0x5CbfA1d4bCCE347aB37D5f33D76F5857e093914c` | [Uniscan](https://sepolia.uniscan.xyz/address/0x5CbfA1d4bCCE347aB37D5f33D76F5857e093914c) · [Sourcify](https://repo.sourcify.dev/1301/0x5CbfA1d4bCCE347aB37D5f33D76F5857e093914c) |
| Demo `LUSD` (`currency0`) | `0x167290182755a50Df9CB018b478E65E05834aBbf` | [Uniscan](https://sepolia.uniscan.xyz/address/0x167290182755a50Df9CB018b478E65E05834aBbf) · [Sourcify](https://repo.sourcify.dev/1301/0x167290182755a50Df9CB018b478E65E05834aBbf) |
| Demo `LETH` (`currency1`) | `0xAd771d3ad31F23e296FD4f90D6079f6fCb9C2929` | [Uniscan](https://sepolia.uniscan.xyz/address/0xAd771d3ad31F23e296FD4f90D6079f6fCb9C2929) · [Sourcify](https://repo.sourcify.dev/1301/0xAd771d3ad31F23e296FD4f90D6079f6fCb9C2929) |

### Live Transaction Proofs (Uniscan Sepolia)

| Milestone | Block | Gas Used | Uniscan Transaction |
|---|---:|---:|---|
| Deploy `LeashHook` (`CREATE2` mined) | `68982713` | `4,906,865` | [`0x0319447f...1a932`](https://sepolia.uniscan.xyz/tx/0x0319447ff1090760466fcfcada87fc469e62289437f231de8e1740a81841a932) |
| Deploy `Backtester` | `68982715` | `2,027,658` | [`0xdfd14c30...08db2`](https://sepolia.uniscan.xyz/tx/0xdfd14c308726a73915ba0ac2b21224369c263936b753dccf97c88e37cb208db2) |
| Initialize `LUSD / LETH` Pool (`afterInitialize`) | `68982876` | `168,713` | [`0x4deffbb4...0e4f2`](https://sepolia.uniscan.xyz/tx/0x4deffbb425b4da8b4944148deec7cb605ecb53b3faf3a9c0a816ac3e1000e4f2) |
| Seeded LP Deposits (`#1` Hold, `#2` Trailing AUTO, `#3` Volatility AUTO) | `68982885–90` | — | [`#1`](https://sepolia.uniscan.xyz/tx/0x52ff2b8050f8ff83bd0c9e2358adc6b1656817da14faeb7525b2380930eb6cd3) · [`#2`](https://sepolia.uniscan.xyz/tx/0x171ca8ddeb6c8b9af180eec4f4bfa6c0785adcb4da34ae65131314ccc84422b5) · [`#3`](https://sepolia.uniscan.xyz/tx/0x99d465973a309f50e1f0b10d70876ca7bfd2c4744773699112fff3b5f10ab4ad) |
| **Keeperless Auto-Rebalance Swap #2** (`Rebalanced` Pos `#2` & `#3`, zero `poke()`) | `68982911` | `616,352` | [`0x7fadeb70...bff0e`](https://sepolia.uniscan.xyz/tx/0x7fadeb70fd4237f8b3d42ef827e75e7a25cb51abce2c91e51bf733ca8adbff0e#eventlog) |
| Adaptive `VolatilityWidth` Re-Rebalance Swaps (`#3` & `#5`, Pos `#3`) | `68982916 / 23` | `475,987 / 508,477` | [`Swap #3`](https://sepolia.uniscan.xyz/tx/0x76b312934067645e28079efd9465ea81779ad6779085a9de02e105f4c53b0abf) · [`Swap #5`](https://sepolia.uniscan.xyz/tx/0x87d38e985f4bf2c8e750531f97782e0779faeafb43a85f2a45118ee76b859b46) |

*(Unichain Mainnet `130` scripts [`script/Deploy.s.sol`](script/Deploy.s.sol), [`script/SeedDemoPool.s.sol`](script/SeedDemoPool.s.sol), and [`test/UnichainMainnetLive.t.sol`](test/UnichainMainnetLive.t.sol) are wired to canonical `PoolManager` `0x1F98400000000000000000000000000000000004` & `V4Quoter` `0xF885781cB68A0BE66AA2AC7eDa5Fe72Bde7dA907` and dry-run verified, ready for mainnet launch.)*

---

## Quickstart & Local Verification

### 1. Build & Test Smart Contracts (`forge 1.8.5`)

```bash
git submodule update --init --recursive
forge fmt --check
forge build --sizes
forge test -vv
```

Run live Unichain fork verification against canonical Uniswap v4 `PoolManager` & `V4Quoter`:

```bash
# Unichain Sepolia (1301) — live & passing today (3/3 tests)
RUN_UNICHAIN_FORK=true forge test --match-contract UnichainSepoliaLive -vv

# Unichain Mainnet (130) — dry-run simulation (no funds required)
WRITE_MANIFEST=false forge script script/Deploy.s.sol --rpc-url https://mainnet.unichain.org --skip-simulation
```

Exact `src/` coverage:

```bash
forge coverage --ir-minimum --no-match-path "^(test|script)/" --no-match-contract LeashInvariantTest
```

### 2. Reproducible 3-Strategy & TWAP-Defense CLI Demo

```bash
forge test --match-contract StrategyComparisonDemo -vv
```

Verified outputs against a real Uniswap v4 `PoolManager` (all starting at ticks `[-120, 120]`):

| Scenario | Hold | Trailing Range | Volatility Width | Outcome Highlights |
|---|---:|---:|---:|---|
| **Choppy market:** `0 -> 310`, 4 round trips `130 <-> 310` | `0.00%` | `+0.91%` (`20.434` vs `20.090` live) | `+0.43%` (`20.229` vs `20.090` live) | Both active strategies beat benchmark (`1W / 0L`) and accrue 10% author fee on excess |
| **Sharp reversal:** `0 -> 310 -> -310` | `0.00%` | `-1.79%` (`20.256` vs `20.623` live) | `-0.01%` (`20.624` vs `20.623` live) | Fixed-width Trailing loses (**$0 fee**, `0W / 1L`); Volatility Width widens defensively and finishes ahead (`1W / 0L`) |
| **Keeperless `afterSwap`:** `0 -> 310 -> 320`, 3 round trips | `0.00%` | `20.348` vs `20.090` live (`+1.28%`) | — | Zero `poke()` calls; rebalanced automatically in block 2 inside `afterSwap` |
| **TWAP manipulation defense:** `+900` flash spike + `+1500` same-block spot attack | — | Spike blocked (`\|900-450\| > 300`); runs once sustained (`+36s`) | — | Same-block `+1500` spot jump leaves TWAP valuation (`80104439175123031724498793753`) and author fee (`0.000282` / `0.034037`) bit-for-bit identical |

### 3. Run the Frontend Locally (`http://localhost:5173`)

```bash
cd web
cp .env.example .env.local   # optional: VITE_PRIVY_APP_ID for the wallet picker
pnpm install                 # pnpm 12 (pinned by packageManager; Node 26)
pnpm run check               # typecheck (tsc -b) + biome check + 1,084 Vitest tests
pnpm dev
```

Or deploy locally on Cancun-enabled Anvil:

```bash
# Terminal 1
anvil --hardfork cancun

# Terminal 2
export ETH_RPC_URL=http://127.0.0.1:8545
sender=$(cast rpc eth_accounts | jq -er '.[0]')
export POOL_MANAGER=$(forge create lib/v4-periphery/lib/v4-core/src/PoolManager.sol:PoolManager \
  --from "$sender" --unlocked --broadcast --json --constructor-args "$sender" | jq -er '.deployedTo')
forge script script/Deploy.s.sol --rpc-url "$ETH_RPC_URL" --sender "$sender" --unlocked --broadcast --slow
forge script script/SeedDemoPool.s.sol --rpc-url "$ETH_RPC_URL" --sender "$sender" --unlocked --broadcast --slow
```

---

## Gas Benchmarks & Test Suites

### Gas Benchmarks ([`LeashBenchmarks.t.sol`](test/LeashBenchmarks.t.sol))

| Operation | Gas Measured | Notes |
|---|---:|---|
| Swap (`afterSwap` telemetry only, 0 queued) | `185,968` | 1-slot 248-bit observation ring write |
| Swap + **1** keeperless auto-rebalance | `463,387` | `+277,419` overhead vs idle swap (`500k` cap) |
| Swap + **2** keeperless auto-rebalances (cap) | `667,710` | `+481,742` overhead (`MAX_AUTO_REBALANCES_PER_SWAP = 2`) |
| `V4Quoter.quoteExactInputSingle` (idle pool) | `82,390` est (`120,029` total) | Exact quote via canonical `V4Quoter` |
| `V4Quoter.quoteExactInputSingle` (2 due moves) | `648,375` est (`680,064` total) | Rebalances isolated in `try/catch`; quote succeeds |
| `Backtester.compare()` (3 strategies × 64 / 170 intervals) | `3,366,819` / `10,943,712` | View call; up to 512 strategy-intervals |

### Test & Coverage Summary

- **Foundry:** **94 tests across 12 suites** (**88 offline** + **3 live Unichain Sepolia fork** + **3 opt-in Mainnet fork**); **99.07% lines / 97.88% statements / 90.24% branches / 98.65% functions** across `src/`; `LeashHook` runtime bytecode **`22,268 B / 24,576 B`** (`2,308 B` headroom), `Backtester` `9,128 B`, `VolatilityWidthStrategy` `2,780 B`.
- **Frontend (`web/`):** **1,084 tests across 47 Vitest suites**, `tsc -b`, and `biome check` across 231 files.

<details>
<summary><strong>All 12 Foundry Suites &amp; Repository Layout</strong></summary>

| Suite | Tests | Covers |
|---|---:|---|
| [`LeashHook.t.sol`](test/LeashHook.t.sol) | 32 | Telemetry ring & wraparound, deposit/CEI/EOA validation, zero-swap trailing, drift clamp, daily rate limit, TWAP-deviation spike rejection & sustained recovery, same-block spot fee immunity, sentinel/tie accounting, single-sided zero-amount deposit & claim, migration, access control, `DemoPoolRouter` safety |
| [`Backtester.t.sol`](test/Backtester.t.sol) | 13 | 3-strategy `compare()`, shared benchmark, `run()` input/candidate parity, TWAP guardrail parity, gas-griefing replay, unregistered candidates, `W/T/L` independence, batch caps |
| [`LeashAutoRebalance.t.sol`](test/LeashAutoRebalance.t.sol) | 9 | Keeperless `_afterSwap`, 1-block anti-sandwich lag, unfundable pullback isolation, cap-of-2 round-robin fairness, reverting/OOG/return-bomb isolation, `eth_estimateGas` safety, O(1) swap-and-pop queue, `OnlySelf` |
| [`VolatilityWidthStrategy.t.sol`](test/VolatilityWidthStrategy.t.sol) | 8 | Volatile widening, calm tightening, live-vs-backtester agreement, `MIN_TICK` boundary drift, `maxDrift = 0` odd-width delta, extreme `maxWidth`, breakout fundability, full-tick fuzz proof |
| [`GuardrailsLib.t.sol`](test/GuardrailsLib.t.sol) | 7 | Boundary checks, overflow-safe `deployedEnough`, `withinTwap`, fuzz proofs |
| [`LeashQuoter.t.sol`](test/LeashQuoter.t.sol) | 5 | Canonical `V4Quoter.quoteExactInputSingle` & `quoteExactOutputSingle` on idle pools, due auto-rebalances, reverting/gas-griefing strategies, native ETH pools |
| [`LeashBenchmarks.t.sol`](test/LeashBenchmarks.t.sol) | 5 | Gas profiles for `afterSwap`, `Backtester.compare()`, and `V4Quoter` |
| [`LeashNativeEth.t.sol`](test/LeashNativeEth.t.sol) | 4 | Exact ETH funding, idle ETH return, permissionless & keeperless native ETH rebalance, ETH author fee claim |
| [`StrategyComparisonDemo.t.sol`](test/StrategyComparisonDemo.t.sol) | 4 | Side-by-side 3-strategy scorecards on choppy, reversal, keeperless paths + TWAP manipulation defense |
| [`UnichainSepoliaLive.t.sol`](test/UnichainSepoliaLive.t.sol) | 3 (fork) | Live Unichain Sepolia `1301` fork verification (`RUN_UNICHAIN_FORK=true`) |
| [`UnichainMainnetLive.t.sol`](test/UnichainMainnetLive.t.sol) | 3 (fork) | Opt-in Unichain Mainnet `130` fork verification (`RUN_UNICHAIN_MAINNET_FORK=true`) |
| [`LeashInvariant.t.sol`](test/LeashInvariant.t.sol) | 1 (4 invariants, 256 runs / 128k calls) | Hook token solvency, guardrail & daily move-cap sovereignty, auto-queue consistency, zero-swap spot-price invariance |

```text
src/
  LeashHook.sol                         hook: telemetry, gas-bounded keeperless afterSwap queue, guardrails, sentinel TWAP benchmark, fees
  interfaces/IStrategy.sol              single view function a strategy implements
  types/LeashTypes.sol                  Guardrails (1-slot), StrategyInput
  libraries/
    Telemetry.sol                       1-slot ring buffer + in-memory closed-block TWAP
    GuardrailsLib.sol                   shared live & replay guardrail / TWAP / rate-limit rules
    RangeMath.sol                       amounts, liquidity, valuation
    StrategyInputLib.sol                shared live & replay strategy input builder
  lens/Backtester.sol                   single-strategy replay and multi-strategy W/T/L scorecards
  strategies/
    HoldStrategy.sol                    control strategy
    TrailingRangeStrategy.sol           fixed-width zero-swap trailing strategy
    VolatilityWidthStrategy.sol         realised-volatility adaptive width strategy
script/
  Deploy.s.sol                          CREATE2 hook mining for Unichain Mainnet (130), Sepolia (1301), and Anvil
  SeedDemoPool.s.sol                    deploys demo tokens + DemoPoolRouter, initializes pool, deposits & seeds multi-block swaps
  DemoPoolRouter.sol                    lightweight v4 router for demo liquidity & tick-targeted swaps
  DemoToken.sol                         mintable ERC-20 for local/testnet demos
test/                                   12 Foundry suites (94 tests)
web/                                    live Vercel dApp (https://leash.fi), 8-slide deck (/slides.html) & SVG diagrams (/graphics/*.svg)
docs/
  DEMO_SCRIPT.md                        timed storyboard and stage cues
  SUBMISSION_CHECKLIST.md               UHI11 Binary Gates & verification checklist
deployments/1301.json                   live Unichain Sepolia (1301) deployed addresses and seeded demo pool manifest
```

</details>

---

## Limitations

Stated plainly:

- **The hook holds the positions.** Each LP's liquidity is isolated in `PoolManager` under its own salt and only the owner can withdraw, migrate, or change guardrails, but `LeashHook` is the on-chain position owner. There is no admin key and no strategy can withdraw or swap funds.
- **Full withdrawal only.** Partial exits and top-ups are deferred to keep `LeashHook` comfortably below the `24,576`-byte EIP-170 runtime limit (`22,268 B`, margin `2,308 B`).
- **Sustained multi-block manipulation still bears market risk.** Same-block swaps are invisible to strategies and fee valuation, and `maxTwapDeviation` blocks transient spikes, but a price distorted across many consecutive blocks will eventually pull the TWAP.
- **Benchmark assumes small position impact.** The `1`-unit sentinel ignores the LP's own price impact; for a very large position this slightly overstates the benchmark, favouring the LP.
- **Backtests are approximate and assume pure strategies.** Prices use recorded end-of-block ticks and interval weights (`0 / 1 / 2`) applied identically to strategy and benchmark. A stateful strategy works live, but its replay is no longer exact.
- **Swaps pay for telemetry and bounded auto-rebalance.** Each swap in a new block writes one storage slot and inspects at most `4` queued positions (executing at most `2` moves, capped at `500k` gas each with `150k` per strategy `staticcall`).
- **Unsupported tokens:** fee-on-transfer and rebasing tokens.

---

## Partner Integration: Unichain

- **Live & Verified on Unichain Sepolia (`1301`) + Mainnet (`130`) Ready:** All 5 core contracts are deployed and verified against Unichain Sepolia's canonical `PoolManager`, with `V4Quoter` verified via live fork test ([`test/UnichainSepoliaLive.t.sol`](test/UnichainSepoliaLive.t.sol)), and Unichain Mainnet (`130`) wired in [`script/Deploy.s.sol`](script/Deploy.s.sol) and [`test/UnichainMainnetLive.t.sol`](test/UnichainMainnetLive.t.sol).
- **1-Second Block Synergy:** Unichain's 1-second block cadence pairs directly with Leash's 1-block anti-sandwich lag ([`src/LeashHook.sol`](src/LeashHook.sol) `_afterSwap` & `_closedObs`), confirming price moves and triggering keeperless auto-rebalances (proven live in [`0x7fadeb70...bff0e`](https://sepolia.uniscan.xyz/tx/0x7fadeb70fd4237f8b3d42ef827e75e7a25cb51abce2c91e51bf733ca8adbff0e#eventlog)) one second later without external keepers or oracles.
- No other partner integrations.

---

## Credits

- **Atrium Academy & Uniswap Hook Incubator (UHI11)** mentors and cohort for feedback and Demo Day showcase.
- Uniswap `v4-core` and `v4-periphery` (`BaseHook`, `LiquidityAmounts`, `HookMiner`, `V4Quoter`, and `Deployers`), pinned as submodules.
- `solmate` for `SafeTransferLib` and `ERC20`.
- The zero-swap redeploy rule is in the spirit of passive rebalancing pioneered by Charm's Alpha Vaults.
- No code is copied from the UHI curriculum, workshops, or earlier projects.

## License

MIT

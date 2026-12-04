# Leash

**Zero-swap, keeperless, oracle-free LP strategy delegation on Uniswap v4 — bounded by per-LP guardrails (including TWAP deviation), auto-rebalanced inside `afterSwap`, paid only above an exact 1-unit sentinel counterfactual benchmark using TWAP valuation, and replayable over 512 blocks on-chain.**

Built for the UHI11 Hookathon theme, **Active Management & Curation** (*Auto-Rebalancing Hooks* & *Performance and Strategy Hooks*).

**Leash** is the protocol, **`LeashHook`** is the hook contract inside it, and **[leash.fi](https://leash.fi)** is the site.

- **Live Production dApp:** [`https://leash.fi`](https://leash.fi) *(read-only out of the box, dual-network Unichain Mainnet `130` + Sepolia `1301`, zero `eth_getLogs`)*
- **Live Slide Deck:** [`https://leash.fi/slides.html`](https://leash.fi/slides.html) *(8-slide presentation + standalone SVG diagrams at [`/graphics/architecture.svg`](https://leash.fi/graphics/architecture.svg), [`/graphics/sentinel-fee.svg`](https://leash.fi/graphics/sentinel-fee.svg), [`/graphics/guardrails-flow.svg`](https://leash.fi/graphics/guardrails-flow.svg))*

> **Live on Unichain Mainnet (Chain ID `130`) & Unichain Sepolia (Chain ID `1301`).** Core Unichain Mainnet contracts (`LeashHook` [`0xdA75B0244cF195B62fAdcce2391b65c6Ba425040`](https://repo.sourcify.dev/130/0xdA75B0244cF195B62fAdcce2391b65c6Ba425040), `Backtester`, and all 3 reference strategies) plus the `LUSD / LETH` demo pool are **Sourcify v2 verified** (with `LeashHook` also Blockscout-verified) against canonical Uniswap v4 `PoolManager` (`0x1F98400000000000000000000000000000000004`) and active keeperless `afterSwap` rebalances; all 5 Unichain Sepolia contracts are **Uniscan Exact Match + Sourcify v2 + Blockscout verified**. Verified by **94 Foundry tests across 12 suites** (88 offline + 3 Unichain Sepolia fork + 3 Unichain Mainnet fork tests all passing; **99.07% line / 90.24% branch coverage** across `src/`, 256-run stateful invariants, real `V4Quoter`, and gas benchmarks) plus `1,023` frontend unit tests across `44` suites. See [Unichain deployments](#4-unichain-deployments-mainnet-130--sepolia-1301) and [Limitations](#limitations).

## The idea in four rules

1. **A strategy can only choose a range.** `IStrategy.nextRange(input)` returns `(move, tickLower, tickUpper)`. It holds no funds, is called via gas-bounded `staticcall` (`150k` gas cap), and has no other power.
2. **The LP's guardrails decide whether that range is accepted.** Width bounds, maximum centre drift per move, moves per UTC day, minimum share of capital deployed after a move, and maximum closed-block TWAP deviation — enforced identically live and in replay.
3. **Moves never swap — and can run keeperlessly inside `afterSwap`.** Opted-in positions join a bounded round-robin queue per pool (`MAX_AUTO_REBALANCES_PER_SWAP = 2`), isolated in a gas-bounded `try/catch` self-call (`500k` gas cap) so a buggy, reverting, or gas-griefing strategy can never revert a swap or a `V4Quoter` quote. Permissionless `poke(id)` stays available as a fallback.
4. **The strategy is paid only above a "did nothing" benchmark, valued at TWAP.** A 1-unit sentinel left at the LP's starting range keeps that counterfactual's fee growth alive on-chain. On exit or migration, both actual and benchmark balances are valued at the closed-block telemetry TWAP price, and the author receives `perfFeeBps` (capped at 20%) only on excess above price-scaled dust tolerance. No outperformance, no fee.

## How Leash compares

| Dimension | Vault Managers (Arrakis / Gamma / Charm) | Keeper / Auction Hooks | **Leash** |
|---|---|---|---|
| Custody & swap risk | Pooled vault; swap-based rebalancers expose LPs to MEV | Vault or external keeper triggers | Per-LP isolated salt in `PoolManager`; **zero-swap redeploy**, LP-owned guardrails |
| Infrastructure | Off-chain keepers & bots | Keepers / external price oracles | **Keeperless `afterSwap`** (gas-bounded) + **oracle-free in-memory TWAP** |
| Fee alignment | Flat % of gross fees (even if losing to hold) | Auction / gross fee cut | **Counterfactual 1-unit sentinel** — paid only on excess above holding |
| Pre-deposit trust | Off-chain marketing charts | Off-chain historical claims | **On-chain 512-block `Backtester.compare()`** + live `W/T/L` |

## Architecture

Built natively for Uniswap v4: `afterSwap` records 1-slot telemetry and runs bounded keeperless rebalances inside the already-unlocked `PoolManager`, while per-LP salt isolation and the 1-unit sentinel benchmark live directly in `PoolManager` without wrapper vaults or external keepers.

```mermaid
flowchart LR
    LP["LP / Judge (web/ dApp)"]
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

### Telemetry & in-memory TWAP

`afterSwap` writes at most one observation per block timestamp into a 512-slot ring: timestamp, tick, and both global fee-growth accumulators, packed into **one storage slot** (248 bits).

- **1-block anti-sandwich lag:** Both `poke(id)` and keeperless `_afterSwap` auto-rebalances skip any observation written in the current `block.timestamp`. A swap in block `N` can never steer a range move in block `N`; the next organic swap in block `N+1` (just 1 second later on Unichain) confirms it as a closed block.
- **Zero-extra-storage TWAP:** `Telemetry.twapTick` computes the time-weighted average tick over the closed `LOOKBACK` window directly in memory. It powers both the `maxTwapDeviation` guardrail (blocking transient spikes until sustained) and `valuationSqrtPriceX96` (blocking same-block spot-price sandwich attacks against performance fees).

### Guardrails

All six fields pack into **128 bits** (a single storage slot; `Guardrails` in [`src/types/LeashTypes.sol`](src/types/LeashTypes.sol)):

| Field | Meaning |
|---|---|
| `minWidth`, `maxWidth` | Narrowest and widest range, in ticks |
| `maxDrift` | Largest shift of the range centre in one move, in ticks |
| `maxMovesPerDay` | Moves allowed per UTC day (can be set to `0` as an instant kill-switch) |
| `minDeployedBps` | Minimum share of position value that must remain in the pool after a move |
| `maxTwapDeviation` | Maximum `|decisionTick - twapTick|` allowed for a move (`0` disables) |

### The benchmark, exactly

A range's fee growth is only tracked by Uniswap v4 while its boundary ticks are initialised. On `deposit` and `migrate`, Leash reserves `SENTINEL = 1` unit of liquidity at the LP's starting range under its own salt (`keccak256(abi.encode("leash.bench", id))`) and records `benchLiquidity = liquidity + SENTINEL` so wide ranges and decimal-mismatched pools never underflow sentinel funding. On `withdraw` or `migrate`, the hook computes:

- starting liquidity amounts at current spot price, plus
- exact fees accrued by the original range, plus
- starting idle balance,

values both actual and benchmark token pairs at the closed-block TWAP price (`valuationSqrtPriceX96`), and credits `perfFeeBps` of `(actual - bench)` pro rata in both tokens when `actual - bench` exceeds a price-scaled dust tolerance (`3` wei token0 + `4` wei token1 valued at TWAP). Settlements within dust tolerance record a **tie** (`0` fee) so untouched positions never pollute win/loss records.

### Backtester & side-by-side scorecards

- `Backtester.run(poolId, strategy, rails, lower, upper, window)` replays up to 512 recorded observations through any deployed `IStrategy` using the exact same `StrategyInputLib`, `GuardrailsLib` (including `withinTwap`), `150k` strategy gas limit, daily rate limit, and no-swap redeploy math as `LeashHook`.
- `Backtester.compare(poolId, candidates, rails, lower, upper, window)` evaluates up to 8 candidates (capped at 512 strategy-intervals) against one shared benchmark and returns each strategy's replay result alongside its registered fee rate and live on-chain `wins / ties / losses` record.

### Reference strategies

| Strategy | Behavior | Uses `input.ticks[]` history? |
|---|---|---|
| [`HoldStrategy`](src/strategies/HoldStrategy.sol) | Never moves. Zero-fee control group. | No |
| [`TrailingRangeStrategy`](src/strategies/TrailingRangeStrategy.sol) | Slides a fixed-width range adjacent to price on the fundable no-swap side when price exits. | No |
| [`VolatilityWidthStrategy`](src/strategies/VolatilityWidthStrategy.sol) | Computes realised tick volatility from `StrategyInput.ticks[]`: widens toward `maxWidth` in turbulent regimes to absorb reversals and tightens toward `minWidth` in calm regimes for denser fees. | **Yes** |

## Layout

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
  Deploy.s.sol                          CREATE2 hook mining for Unichain Mainnet (130), Sepolia (1301), and Anvil; writes deployments/<chainId>.json
  SeedDemoPool.s.sol                    deploys demo tokens + DemoPoolRouter, initializes pool, deposits & seeds multi-block swaps
  DemoPoolRouter.sol                    lightweight v4 router for demo liquidity & tick-targeted swaps
  DemoToken.sol                         mintable ERC-20 for local/testnet demos
test/                                   12 Foundry suites (94 tests: 88 offline + 6 opt-in Unichain Sepolia/Mainnet fork tests)
web/                                    live Vercel dApp (https://leash.fi), 8-slide deck (/slides.html) & SVG diagrams (/graphics/*.svg)
docs/
  DEMO_SCRIPT.md                        ≤4:30 spoken video storyboard (human voice, no AI voices)
  SUBMISSION_CHECKLIST.md               UHI11 Binary Gates, verification commands & submission readiness checklist
deployments/130.json                    live Unichain Mainnet (130) deployed addresses and seeded demo pool manifest
deployments/1301.json                   live Unichain Sepolia (1301) deployed addresses and seeded demo pool manifest
```

## Quickstart

### 1. Build & test contracts

Requires Foundry (verified on `forge 1.8.5`).

```bash
git submodule update --init --recursive
forge fmt --check
forge build --sizes
forge test -vv
```

Run the opt-in **live Unichain fork verification suites** against canonical Uniswap v4 `PoolManager` & `V4Quoter`:

```bash
# Unichain Mainnet (130) — live & verified (3/3 tests pass)
RUN_UNICHAIN_MAINNET_FORK=true forge test --match-contract UnichainMainnetLive -vv

# Unichain Sepolia (1301) — live & verified (3/3 tests pass)
RUN_UNICHAIN_FORK=true forge test --match-contract UnichainSepoliaLive -vv
```

Exact `src/` coverage (path-anchored so `src/lens/Backtester.sol` is included):

```bash
forge coverage --ir-minimum --no-match-path "^(test|script)/" --no-match-contract LeashInvariantTest
```

### 2. Reproducible 3-strategy & TWAP-defense CLI demo

```bash
forge test --match-contract StrategyComparisonDemo -vv
```

Verified outputs against a real local Uniswap v4 `PoolManager` (all starting at ticks `[-120, 120]`):

| Scenario | Hold | Trailing Range | Volatility Width | Outcome highlights |
|---|---:|---:|---:|---|
| **Choppy market:** `0 → 310`, then 4 round trips `130 ↔ 310` | `0.00%` | `+0.91%` replay (`20.434` vs `20.090` live) | `+0.43%` replay (`20.229` vs `20.090` live) | Both active strategies beat benchmark (`1W / 0L`) and accrue 10% author fee on excess |
| **Sharp reversal:** `0 → 310 → -310` | `0.00%` | `-1.79%` replay (`20.256` vs `20.623` live) | `-0.01%` replay (`20.624` vs `20.623` live) | Fixed-width Trailing loses (**0 fee**, `0W / 1L`); Volatility Width widens defensively and slightly outperforms live (`1W / 0L`) |
| **Keeperless `afterSwap`:** `0 → 310 → 320`, then 3 round trips `130 ↔ 310` | `0.00%` | `20.348` vs `20.090` live (`+1.28%`) | — | Zero `poke()` calls; rebalanced automatically on block 2 inside `afterSwap` |
| **TWAP manipulation defense:** `+900` flash spike + same-block `+1500` spot attack | — | Spike blocked (`\|900-450\| > 300`); executes once sustained (`+36s`) | — | Same-block `+1500` spot jump leaves TWAP valuation (`80104439175123031724498793753`) and author fee (`0.000282` token0 / `0.034037` token1) bit-for-bit identical |

### 3. Live Production dApp, Slide Deck & Local Anvil

- **Production dApp:** Open [`https://leash.fi`](https://leash.fi) (hosted on Vercel `w3gpt/leash-hook`) — supports dual-network **Unichain Mainnet (`130`) / Sepolia (`1301`)** switching (defaulting to Mainnet `130` once synced) with live telemetry, `Backtester.compare()`, and seeded positions `#1/#2/#3` read-only with **zero `eth_getLogs`**.
- **Presentation Deck & SVGs:** Open [`https://leash.fi/slides.html`](https://leash.fi/slides.html) (8-slide keyboard deck) and standalone graphics at `/graphics/{architecture,guardrails-flow,sentinel-fee}.svg`.

Run the frontend locally (`http://localhost:5173`):

```bash
cd web
cp .env.example .env.local   # optional: VITE_PRIVY_APP_ID for the wallet picker (see the file)
pnpm install                 # pnpm 12 (pinned by packageManager); or: npx -y pnpm@12.26.0 install
pnpm dev
```

The site is React 19 + Vite 8 + TypeScript 7, wagmi 3 / viem 2, and Privy for connecting an external wallet (no embedded wallets, no login). Without `VITE_PRIVY_APP_ID` it connects straight to the browser's injected wallet. `pnpm run check` runs the typecheck, Biome and the test suite.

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

### 4. Unichain deployments (Mainnet `130` & Sepolia `1301`)

#### Unichain Mainnet (`chainId 130`) — Live & Verified

Deployed live against Unichain Mainnet's canonical Uniswap v4 `PoolManager` via the canonical `CREATE2_FACTORY` (`0x4e59b44847b379578588920cA78FbF26c0B4956C`), with a seeded `LUSD / LETH` (`0.30%`, `tickSpacing 60`) demo pool where Positions `#2` (`TrailingRangeStrategy`, `[+60, +300]`, `+0.86%` over sentinel) and `#3` (`VolatilityWidthStrategy`, `[-180, +300]`, `+0.35%` over sentinel) rebalanced keeperlessly inside `_afterSwap` with zero `poke()` calls.

| Contract / Asset | Unichain Mainnet Address | Source Verification & Explorer |
|---|---|---|
| Canonical `PoolManager` | `0x1F98400000000000000000000000000000000004` | [Uniscan](https://uniscan.xyz/address/0x1F98400000000000000000000000000000000004) |
| Canonical `V4Quoter` | `0xF885781cB68A0BE66AA2AC7eDa5Fe72Bde7dA907` | [Uniscan](https://uniscan.xyz/address/0xF885781cB68A0BE66AA2AC7eDa5Fe72Bde7dA907) |
| **`LeashHook`** | `0xdA75B0244cF195B62fAdcce2391b65c6Ba425040` | [Sourcify v2](https://repo.sourcify.dev/130/0xdA75B0244cF195B62fAdcce2391b65c6Ba425040) · [Blockscout](https://unichain.blockscout.com/address/0xdA75B0244cF195B62fAdcce2391b65c6Ba425040#code) · [Uniscan](https://uniscan.xyz/address/0xdA75B0244cF195B62fAdcce2391b65c6Ba425040) |
| **`Backtester`** | `0xFC9B8817101fbb681138fC2441076195d9078Ac8` | [Sourcify v2](https://repo.sourcify.dev/130/0xFC9B8817101fbb681138fC2441076195d9078Ac8) · [Uniscan](https://uniscan.xyz/address/0xFC9B8817101fbb681138fC2441076195d9078Ac8) |
| **`HoldStrategy`** | `0xA58649669F6cD27ba7c61e77d2Fcf799388eee51` | [Sourcify v2](https://repo.sourcify.dev/130/0xA58649669F6cD27ba7c61e77d2Fcf799388eee51) · [Uniscan](https://uniscan.xyz/address/0xA58649669F6cD27ba7c61e77d2Fcf799388eee51) |
| **`TrailingRangeStrategy`** | `0x1F5F020AB5ac2DE55e568cc992d0Cd356607ed54` | [Sourcify v2](https://repo.sourcify.dev/130/0x1F5F020AB5ac2DE55e568cc992d0Cd356607ed54) · [Uniscan](https://uniscan.xyz/address/0x1F5F020AB5ac2DE55e568cc992d0Cd356607ed54) |
| **`VolatilityWidthStrategy`** | `0x437C175A9165f305e9302E9c9Aa79D22e6D8b21A` | [Sourcify v2](https://repo.sourcify.dev/130/0x437C175A9165f305e9302E9c9Aa79D22e6D8b21A) · [Uniscan](https://uniscan.xyz/address/0x437C175A9165f305e9302E9c9Aa79D22e6D8b21A) |
| `DemoPoolRouter` | `0x5CbfA1d4bCCE347aB37D5f33D76F5857e093914c` | [Sourcify v2](https://repo.sourcify.dev/130/0x5CbfA1d4bCCE347aB37D5f33D76F5857e093914c) · [Uniscan](https://uniscan.xyz/address/0x5CbfA1d4bCCE347aB37D5f33D76F5857e093914c) |
| Demo `LUSD` (`currency0`) | `0x167290182755a50Df9CB018b478E65E05834aBbf` | [Sourcify v2](https://repo.sourcify.dev/130/0x167290182755a50Df9CB018b478E65E05834aBbf) · [Uniscan](https://uniscan.xyz/address/0x167290182755a50Df9CB018b478E65E05834aBbf) |
| Demo `LETH` (`currency1`) | `0xAd771d3ad31F23e296FD4f90D6079f6fCb9C2929` | [Sourcify v2](https://repo.sourcify.dev/130/0xAd771d3ad31F23e296FD4f90D6079f6fCb9C2929) · [Uniscan](https://uniscan.xyz/address/0xAd771d3ad31F23e296FD4f90D6079f6fCb9C2929) |

- **Mainnet Demo `PoolId`:** `0x9ce006b5db49d6ecc9c783a6f1a4b334588a236d34910f914c6bed8326a68952` (full manifest in [`deployments/130.json`](deployments/130.json))

| Mainnet Milestone | Block | Gas Used | Uniscan Transaction |
|---|---:|---:|---|
| Deploy `LeashHook` (CREATE2 mined) | `65623427` | `4,906,673` | [`0xfc90cb38...d4496`](https://uniscan.xyz/tx/0xfc90cb387ef1c5512f78bc2e85df1553addd19c509ec9a57a10eece9b3bd4496) |
| Deploy `Backtester` | `65623430` | `2,027,658` | [`0x3d5f7441...8a914`](https://uniscan.xyz/tx/0x3d5f74413ce2643e32e3ac83df2da01323f90cbd67917779462bc276b1e8a914) |
| Initialize `LUSD / LETH` Pool (`afterInitialize`) | `65623727` | `168,713` | [`0x7ebfe975...9f122`](https://uniscan.xyz/tx/0x7ebfe97569d492993369e5293fcba5be00d0857dfaad07806c44ac449189f122) |
| Seeded LP Deposits (`#1` Hold, `#2` Trailing AUTO, `#3` Volatility AUTO) | `65623747–52` | — | [`#1`](https://uniscan.xyz/tx/0x42765bf04014a691933987c0ee5ef3934e6abe161b4f7b7d92fd8c97d78c65bb) · [`#2`](https://uniscan.xyz/tx/0x35e718cf4f7d7de842a626b31ac12c03d4bceb5fdeb6bf90bfff6fd6ef987cbd) · [`#3`](https://uniscan.xyz/tx/0xcb7c084b497e735092fc6c24b234fb9f570a526c5cfd63fc2aa68da0c31b7b33) |
| **Keeperless Auto-Rebalance Swap #2** (emits `Rebalanced` for Pos `#2` & `#3`, zero `poke()`) | `65623756` | `616,352` | [`0x8b582cae...94daef`](https://uniscan.xyz/tx/0x8b582cae3e521217d382149715a81387773b8e7a3fbb8f07d97878ebd594daef) |
| Adaptive `VolatilityWidth` Re-Rebalance Swaps (`#3` & `#5`, ID `3`) | `65623759 / 65` | `475,987 / 508,477` | [`Swap #3`](https://uniscan.xyz/tx/0x8beae66e5e8e9e1e5aa60508e6767fbcb01b32c8b8ab39e23306fe3ceee21d04) · [`Swap #5`](https://uniscan.xyz/tx/0x1e4f06f51e10332fa7e1dc69244b121dbbc5c334dfa810d99bf19d264399efcc) |

#### Unichain Sepolia (`chainId 1301`) — Live & Verified

Deployed live against Unichain Sepolia's canonical Uniswap v4 `PoolManager` via the canonical `CREATE2_FACTORY` (`0x4e59b44847b379578588920cA78FbF26c0B4956C`), with a seeded `LUSD / LETH` (`0.30%`, `tickSpacing 60`) demo pool where Positions `#2` (`TrailingRangeStrategy`, `[+60, +300]`, `+0.86%` over sentinel) and `#3` (`VolatilityWidthStrategy`, `[-180, +300]`, `+0.35%` over sentinel) rebalanced keeperlessly inside `_afterSwap` with zero `poke()` calls.

| Contract / Asset | Unichain Sepolia Address | Source Verification |
|---|---|---|
| Canonical `PoolManager` | `0x00B036B58a818B1BC34d502D3fE730Db729e62AC` | [Uniscan](https://sepolia.uniscan.xyz/address/0x00B036B58a818B1BC34d502D3fE730Db729e62AC) |
| Canonical `V4Quoter` | `0x572B9cDBcd8c2b8F3Fe849B9d250F35284455d7f` | [Uniscan](https://sepolia.uniscan.xyz/address/0x572B9cDBcd8c2b8F3Fe849B9d250F35284455d7f) |
| **`LeashHook`** | `0xEA3ef1025c43d025d7A151F09a17d563fb025040` | [Uniscan Exact Match](https://sepolia.uniscan.xyz/address/0xEA3ef1025c43d025d7A151F09a17d563fb025040#code) · [Blockscout](https://unichain-sepolia.blockscout.com/address/0xEA3ef1025c43d025d7A151F09a17d563fb025040#code) · [Sourcify](https://repo.sourcify.dev/1301/0xEA3ef1025c43d025d7A151F09a17d563fb025040) |
| **`Backtester`** | `0xFC9B8817101fbb681138fC2441076195d9078Ac8` | [Uniscan Exact Match](https://sepolia.uniscan.xyz/address/0xFC9B8817101fbb681138fC2441076195d9078Ac8#code) · [Blockscout](https://unichain-sepolia.blockscout.com/address/0xFC9B8817101fbb681138fC2441076195d9078Ac8#code) · [Sourcify](https://repo.sourcify.dev/1301/0xFC9B8817101fbb681138fC2441076195d9078Ac8) |
| **`HoldStrategy`** | `0xA58649669F6cD27ba7c61e77d2Fcf799388eee51` | [Uniscan Exact Match](https://sepolia.uniscan.xyz/address/0xA58649669F6cD27ba7c61e77d2Fcf799388eee51#code) · [Sourcify](https://repo.sourcify.dev/1301/0xA58649669F6cD27ba7c61e77d2Fcf799388eee51) |
| **`TrailingRangeStrategy`** | `0x1F5F020AB5ac2DE55e568cc992d0Cd356607ed54` | [Uniscan Exact Match](https://sepolia.uniscan.xyz/address/0x1F5F020AB5ac2DE55e568cc992d0Cd356607ed54#code) · [Sourcify](https://repo.sourcify.dev/1301/0x1F5F020AB5ac2DE55e568cc992d0Cd356607ed54) |
| **`VolatilityWidthStrategy`** | `0x437C175A9165f305e9302E9c9Aa79D22e6D8b21A` | [Uniscan Exact Match](https://sepolia.uniscan.xyz/address/0x437C175A9165f305e9302E9c9Aa79D22e6D8b21A#code) · [Sourcify](https://repo.sourcify.dev/1301/0x437C175A9165f305e9302E9c9Aa79D22e6D8b21A) |
| `DemoPoolRouter` | `0x5CbfA1d4bCCE347aB37D5f33D76F5857e093914c` | [Uniscan](https://sepolia.uniscan.xyz/address/0x5CbfA1d4bCCE347aB37D5f33D76F5857e093914c) · [Sourcify Verified](https://repo.sourcify.dev/1301/0x5CbfA1d4bCCE347aB37D5f33D76F5857e093914c) |
| Demo `LUSD` (`currency0`) | `0x167290182755a50Df9CB018b478E65E05834aBbf` | [Uniscan](https://sepolia.uniscan.xyz/address/0x167290182755a50Df9CB018b478E65E05834aBbf) · [Sourcify Verified](https://repo.sourcify.dev/1301/0x167290182755a50Df9CB018b478E65E05834aBbf) |
| Demo `LETH` (`currency1`) | `0xAd771d3ad31F23e296FD4f90D6079f6fCb9C2929` | [Uniscan](https://sepolia.uniscan.xyz/address/0xAd771d3ad31F23e296FD4f90D6079f6fCb9C2929) · [Sourcify Verified](https://repo.sourcify.dev/1301/0xAd771d3ad31F23e296FD4f90D6079f6fCb9C2929) |

- **Demo `PoolId`:** `0x432f23a4af68e1fef78b175c6a7086dcaf71d93a056c6b72d50751dba224d329` (full manifest in [`deployments/1301.json`](deployments/1301.json))

#### Live Unichain Sepolia Transaction Proofs

Verify live execution on Uniscan in one click:

| Milestone | Block | Gas Used | Uniscan Transaction |
|---|---:|---:|---|
| Deploy `LeashHook` (CREATE2 mined) | `68982713` | `4,906,865` | [`0x0319447f...1a932`](https://sepolia.uniscan.xyz/tx/0x0319447ff1090760466fcfcada87fc469e62289437f231de8e1740a81841a932) |
| Deploy `Backtester` | `68982715` | `2,027,658` | [`0xdfd14c30...08db2`](https://sepolia.uniscan.xyz/tx/0xdfd14c308726a73915ba0ac2b21224369c263936b753dccf97c88e37cb208db2) |
| Initialize `LUSD / LETH` Pool (`afterInitialize`) | `68982876` | `168,713` | [`0x4deffbb4...0e4f2`](https://sepolia.uniscan.xyz/tx/0x4deffbb425b4da8b4944148deec7cb605ecb53b3faf3a9c0a816ac3e1000e4f2) |
| Seeded LP Deposits (`#1` Hold, `#2` Trailing AUTO, `#3` Volatility AUTO) | `68982885–90` | — | [`#1`](https://sepolia.uniscan.xyz/tx/0x52ff2b8050f8ff83bd0c9e2358adc6b1656817da14faeb7525b2380930eb6cd3) · [`#2`](https://sepolia.uniscan.xyz/tx/0x171ca8ddeb6c8b9af180eec4f4bfa6c0785adcb4da34ae65131314ccc84422b5) · [`#3`](https://sepolia.uniscan.xyz/tx/0x99d465973a309f50e1f0b10d70876ca7bfd2c4744773699112fff3b5f10ab4ad) |
| **Keeperless Auto-Rebalance Swap #2** (emits `Rebalanced` for Pos `#2` & `#3`, zero `poke()`) | `68982911` | `616,352` | [`0x7fadeb70...bff0e`](https://sepolia.uniscan.xyz/tx/0x7fadeb70fd4237f8b3d42ef827e75e7a25cb51abce2c91e51bf733ca8adbff0e) |
| Adaptive `VolatilityWidth` Re-Rebalance Swaps (`#3` & `#5`, ID `3`) | `68982916 / 23` | `475,987 / 508,477` | [`Swap #3`](https://sepolia.uniscan.xyz/tx/0x76b312934067645e28079efd9465ea81779ad6779085a9de02e105f4c53b0abf) · [`Swap #5`](https://sepolia.uniscan.xyz/tx/0x87d38e985f4bf2c8e750531f97782e0779faeafb43a85f2a45118ee76b859b46) |

To verify live Mainnet or Sepolia state, or broadcast fresh deployments:

```bash
# Live fork verification against real Unichain Mainnet (130) state & canonical V4Quoter (3/3 tests)
RUN_UNICHAIN_MAINNET_FORK=true forge test --match-contract UnichainMainnetLive -vv

# Live fork verification against real Unichain Sepolia (1301) state & canonical V4Quoter (3/3 tests)
RUN_UNICHAIN_FORK=true forge test --match-contract UnichainSepoliaLive -vv

# Fresh broadcast & seed on Unichain Mainnet (130) (requires funded keystore; --slow required for multi-block swaps)
POOL_MANAGER=0x1F98400000000000000000000000000000000004 \
  forge script script/Deploy.s.sol --rpc-url https://mainnet.unichain.org --account <keystore> --broadcast --slow
forge script script/SeedDemoPool.s.sol --rpc-url https://mainnet.unichain.org --account <keystore> --broadcast --slow

# Fresh broadcast on Unichain Sepolia (1301)
forge script script/Deploy.s.sol --rpc-url https://sepolia.unichain.org --account <keystore> --broadcast --verify --slow
forge script script/SeedDemoPool.s.sol --rpc-url https://sepolia.unichain.org --account <keystore> --broadcast --slow
```

## Gas Benchmarks

Measured via [`test/LeashBenchmarks.t.sol`](test/LeashBenchmarks.t.sol) (`forge test --match-contract LeashBenchmarks -vv`):

| Operation | Gas Measured | Notes |
|---|---:|---|
| Swap (`afterSwap` telemetry only, 0 queued) | `185,968` | 1-slot 248-bit observation ring write |
| Swap + **1** keeperless auto-rebalance | `463,387` | `+277,419` overhead vs idle swap |
| Swap + **2** keeperless auto-rebalances (cap) | `667,710` | `+481,742` overhead (`MAX_AUTO_REBALANCES_PER_SWAP = 2`) |
| `V4Quoter.quoteExactInputSingle` (idle pool) | `82,390` est (`120,029` total) | Exact quote via Uniswap v4 `V4Quoter` |
| `V4Quoter.quoteExactInputSingle` (2 due auto-rebalances) | `648,375` est (`680,064` total) | Rebalances isolated in `try/catch`; quote succeeds |
| `Backtester.compare()` (3 strategies × 64 intervals) | `3,366,819` | View call; 192 strategy-intervals |
| `Backtester.compare()` (3 strategies × 170 intervals) | `10,943,712` | View call; 510 strategy-intervals (near 512 cap) |

## Tests & verification

**94 tests across 12 Foundry suites** (**88 passed, 0 failed, 6 opt-in Unichain fork tests skipped** offline in CI; **94/94** verified passing across live Unichain Mainnet `130` via `RUN_UNICHAIN_MAINNET_FORK=true` and Sepolia `1301` via `RUN_UNICHAIN_FORK=true`; **99.07% lines / 97.88% statements / 90.24% branches / 98.65% functions** across `src/`; `LeashHook` runtime bytecode **22,268 B / 24,576 B**, `Backtester` **9,128 B**, `VolatilityWidthStrategy` **2,780 B**):

| Suite | Tests | Covers |
|---|---:|---|
| [`LeashHook.t.sol`](test/LeashHook.t.sol) | 32 | Telemetry ring & wraparound, deposit/CEI/EOA validation, zero-swap trailing, drift clamp, daily rate limit, TWAP-deviation spike rejection & sustained recovery, TWAP fee immunity to same-block spot manipulation, wide-range & decimal-mismatched sentinel/tie accounting, single-sided zero-amount deposit & claim, rogue & idle-parking blocks, migration, access control, `DemoPoolRouter` safety |
| [`Backtester.t.sol`](test/Backtester.t.sol) | 13 | 3-strategy `compare()`, shared benchmark, `run()` input/candidate parity, TWAP guardrail parity, gas-griefing strategy replay, unregistered candidates, `W/T/L` independence from replay window, batch caps |
| [`LeashAutoRebalance.t.sol`](test/LeashAutoRebalance.t.sol) | 9 | Keeperless `_afterSwap` execution, 1-block anti-sandwich lag, unfundable pullback isolation, cap-of-2 round-robin fairness, reverting/rogue/OOG/return-bomb gas-grief isolation, `eth_estimateGas` non-starvation, O(1) swap-and-pop queue integrity, `OnlySelf` guard |
| [`VolatilityWidthStrategy.t.sol`](test/VolatilityWidthStrategy.t.sol) | 8 | Volatile widening, calm tightening, live-vs-backtester agreement, `MIN_TICK` boundary drift, `maxDrift = 0` odd-width delta, extreme `maxWidth` safety, breakout fundability, full-tick fuzz proof of `GuardrailsLib.allows` |
| [`GuardrailsLib.t.sol`](test/GuardrailsLib.t.sol) | 7 | Boundary cases, overflow-safe `deployedEnough`, `withinTwap` checks, fuzz tests proving accepted moves respect every guardrail |
| [`LeashQuoter.t.sol`](test/LeashQuoter.t.sol) | 5 | Real `V4Quoter.quoteExactInputSingle` & `quoteExactOutputSingle` accuracy on idle pools, pools with due auto-rebalance positions, reverting & gas-griefing strategies queued, and native ETH pools |
| [`LeashBenchmarks.t.sol`](test/LeashBenchmarks.t.sol) | 5 | Exact gas profiles for `afterSwap` (idle / 1 rebalance / 2 rebalances), `Backtester.compare()` (64 & 170 intervals), and `V4Quoter` quotes |
| [`LeashNativeEth.t.sol`](test/LeashNativeEth.t.sol) | 4 | Exact ETH funding, idle ETH return, permissionless & keeperless native ETH rebalance, ETH author fee claim |
| [`StrategyComparisonDemo.t.sol`](test/StrategyComparisonDemo.t.sol) | 4 | Side-by-side 3-strategy scorecards on choppy, reversal, keeperless paths, plus end-to-end TWAP flash-spike & fee-shaving manipulation defense demo |
| [`UnichainSepoliaLive.t.sol`](test/UnichainSepoliaLive.t.sol) | 3 (opt-in fork) | Live Unichain Sepolia `1301` fork verification: canonical `V4Quoter` quoting, live `Backtester.compare()` & Positions `#1/#2/#3`, and fresh deposit → swap → withdraw E2E lifecycle (`RUN_UNICHAIN_FORK=true`) |
| [`UnichainMainnetLive.t.sol`](test/UnichainMainnetLive.t.sol) | 3 (opt-in fork) | Live Unichain Mainnet `130` fork verification against canonical `PoolManager` (`0x1F984000...0004`) & `V4Quoter` (`0xF885781c...dA907`), live Positions `#1/#2/#3`, and fresh E2E lifecycle (`RUN_UNICHAIN_MAINNET_FORK=true`) |
| [`LeashInvariant.t.sol`](test/LeashInvariant.t.sol) | 1 (4 invariants, 256 runs / 128k calls) | Hook token solvency, guardrail & daily move-cap sovereignty, auto-queue consistency, zero-swap spot-price invariance |

## Limitations

Stated plainly:

- **The hook holds the positions.** Each LP's liquidity is isolated in `PoolManager` under its own salt and only the owner can withdraw, migrate, or change guardrails, but `LeashHook` is the on-chain position owner. There is no admin key and no strategy can withdraw or swap funds.
- **Full withdrawal only.** Partial exits and top-ups are deferred to keep `LeashHook` comfortably below the 24,576-byte EIP-170 runtime limit (currently 22,268 B, margin 2,308 B).
- **Sustained multi-block manipulation still bears market risk.** Same-block swaps are invisible to strategies and fee valuation, and `maxTwapDeviation` blocks sudden spikes, but a price distorted across many consecutive blocks will eventually pull the TWAP.
- **Benchmark assumes small position impact.** The 1-unit sentinel ignores the LP's own price impact; for a very large position this slightly overstates the benchmark, favouring the LP.
- **Backtests are approximate and assume pure strategies.** Prices use recorded end-of-block ticks and interval weights (`0 / 1 / 2`) applied identically to strategy and benchmark. A stateful strategy works live, but its replay is no longer exact.
- **Swaps pay for telemetry and bounded auto-rebalance.** Each swap in a new block writes one storage slot and inspects at most 4 queued positions (executing at most 2 moves, capped at `500k` gas each with `150k` per strategy `staticcall`).
- **Unsupported tokens:** fee-on-transfer and rebasing tokens.

## Partner integrations

- **Unichain (Live & Verified on Unichain Mainnet `130` & Unichain Sepolia `1301`):**
  - **Mainnet (`130`):** All 5 core contracts (`LeashHook` `0xdA75B0244cF195B62fAdcce2391b65c6Ba425040`, `Backtester` `0xFC9B8817101fbb681138fC2441076195d9078Ac8`, `HoldStrategy`, `TrailingRangeStrategy`, `VolatilityWidthStrategy`) and the 3 demo helpers are deployed live and **Sourcify v2 verified** (with `LeashHook` also Blockscout-verified) against canonical `PoolManager` (`0x1F98400000000000000000000000000000000004`), with canonical `V4Quoter` (`0xF885781cB68A0BE66AA2AC7eDa5Fe72Bde7dA907`) and live positions verified by `test/UnichainMainnetLive.t.sol` (`3/3` passing).
  - **Sepolia (`1301`):** All 5 core contracts (`LeashHook` `0xEA3ef1025c43d025d7A151F09a17d563fb025040`) are **Uniscan Exact Match + Sourcify v2 + Blockscout verified** against canonical `PoolManager` (`0x00B036B58a818B1BC34d502D3fE730Db729e62AC`), with canonical `V4Quoter` (`0x572B9cDBcd8c2b8F3Fe849B9d250F35284455d7f`) verified by `test/UnichainSepoliaLive.t.sol` (`3/3` passing).
  - Unichain's 1-second block cadence pairs directly with Leash's 1-block closed-block anti-sandwich telemetry lag (`src/LeashHook.sol` `_afterSwap` & `_closedObs`), confirming organic price moves and triggering keeperless auto-rebalances (proven live on Mainnet in tx [`0x8b582cae...94daef`](https://uniscan.xyz/tx/0x8b582cae3e521217d382149715a81387773b8e7a3fbb8f07d97878ebd594daef) and on Sepolia in tx [`0x7fadeb70...bff0e`](https://sepolia.uniscan.xyz/tx/0x7fadeb70fd4237f8b3d42ef827e75e7a25cb51abce2c91e51bf733ca8adbff0e)) one second later without external keepers or off-chain oracles.
  - **Code locations:** [`deployments/130.json`](deployments/130.json) & [`deployments/1301.json`](deployments/1301.json) (live deployed addresses & seeded `poolId`s), [`script/Deploy.s.sol`](script/Deploy.s.sol) (Unichain Mainnet `130` & Sepolia `1301` canonical `PoolManager` defaults + `CREATE2_FACTORY` hook mining), [`script/SeedDemoPool.s.sol`](script/SeedDemoPool.s.sol) (pool initialization, deposits & multi-block swaps), [`test/UnichainMainnetLive.t.sol`](test/UnichainMainnetLive.t.sol) + [`test/UnichainSepoliaLive.t.sol`](test/UnichainSepoliaLive.t.sol) (fork verification against canonical `V4Quoter` & live pool state), and [`web/src/lib/chains.ts`](web/src/lib/chains.ts) + [`web/src/generated/deployments.ts`](web/src/generated/deployments.ts) (dual-network Unichain Mainnet/Sepolia RPC & Uniscan explorer links).

No other partner integrations.

## Credits

- Uniswap `v4-core` and `v4-periphery` (`BaseHook`, `LiquidityAmounts`, `HookMiner`, `V4Quoter`, and `Deployers`), pinned as submodules.
- `solmate` for `SafeTransferLib` and `ERC20`.
- The no-swap redeploy rule is in the spirit of passive rebalancing pioneered by Charm's Alpha Vaults.
- No code is copied from the UHI curriculum, workshops, or earlier projects.

## License

MIT

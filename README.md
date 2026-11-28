# Leash

**Zero-swap, keeperless, oracle-free LP strategy delegation on Uniswap v4 — bounded by per-LP guardrails (including TWAP deviation), auto-rebalanced inside `afterSwap`, paid only above an exact 1-unit sentinel counterfactual benchmark using TWAP valuation, and replayable over 512 blocks on-chain.**

Built for the UHI11 Hookathon theme, *Active Management & Curation*.

> Hookathon submission — **live on Unichain Sepolia (Chain ID `1301`)**. `LeashHook` ([`0xEA3ef1025c43d025d7A151F09a17d563fb025040`](https://sepolia.uniscan.xyz/address/0xEA3ef1025c43d025d7A151F09a17d563fb025040)), `Backtester`, all three reference strategies, and a seeded `LUSD / LETH` demo pool are deployed against Unichain Sepolia's canonical Uniswap v4 `PoolManager` (`0x00B036B58a818B1BC34d502D3fE730Db729e62AC`). All 82 Foundry tests (including 256-run stateful invariants and real `V4Quoter` tests) and the interactive `web/` dApp are verified end-to-end. See [Unichain Sepolia live deployment](#4-unichain-sepolia-live-deployment-chainid-1301) and [Limitations](#limitations).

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

- **1-block anti-sandwich lag:** Both `poke(id)` and keeperless `_afterSwap` auto-rebalances skip any observation written in the current `block.timestamp`. A swap in block `N` can never steer a range move in block `N`; the next organic swap in block `N+1` confirms it as a closed block.
- **Zero-extra-storage TWAP:** `Telemetry.twapTick` computes the time-weighted average tick over the closed `LOOKBACK` window directly in memory. It powers both the `maxTwapDeviation` guardrail (blocking transient multi-block spikes until sustained) and `valuationSqrtPriceX96` (blocking same-block spot-price sandwich attacks against performance fees).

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
  Deploy.s.sol                          CREATE2 hook mining, deploys & registers all 3 strategies, writes deployments/<chainId>.json
  SeedDemoPool.s.sol                    deploys demo tokens + DemoPoolRouter, initializes pool, deposits & seeds choppy swaps
  DemoPoolRouter.sol                    lightweight v4 router for demo liquidity & tick-targeted swaps
  DemoToken.sol                         mintable ERC-20 for local/testnet demos
test/                                   9 Foundry suites (82 tests): unit, fuzz, stateful invariants, V4Quoter, gas-grief, native ETH, demo
web/                                    interactive React + Vite + wagmi + viem dApp (Leaderboard, Telemetry Chart, Deposit/Positions/Swap)
docs/DEMO_SCRIPT.md                     ≤4:30 spoken video storyboard (human voice, no AI voices)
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

Exact `src/` coverage (path-anchored so `src/lens/Backtester.sol` is included):

```bash
forge coverage --ir-minimum --no-match-path "^(test|script)/" --no-match-contract LeashInvariantTest
```

### 2. Reproducible 3-strategy CLI demo

```bash
forge test --match-contract StrategyComparisonDemo -vv
```

Verified outputs against a real local Uniswap v4 `PoolManager` (all starting at ticks `[-120, 120]`):

| Scenario | Hold | Trailing Range | Volatility Width | Outcome highlights |
|---|---:|---:|---:|---|
| **Choppy market:** `0 → 310`, then 4 round trips `130 ↔ 310` | `0.00%` | `+0.91%` replay (`20.434` vs `20.090` live) | `+0.43%` replay (`20.229` vs `20.090` live) | Both active strategies beat benchmark (`1W / 0L`) and accrue 10% author fee on excess |
| **Sharp reversal:** `0 → 310 → -310` | `0.00%` | `-1.79%` replay (`20.256` vs `20.623` live) | `-0.01%` replay (`20.624` vs `20.623` live) | Fixed-width Trailing loses (**0 fee**, `0W / 1L`); Volatility Width widens defensively and slightly outperforms live (`1W / 0L`) |
| **Keeperless `afterSwap`:** `0 → 310 → 320`, then 3 round trips `130 ↔ 310` | `0.00%` | `20.348` vs `20.090` live (`+1.28%`) | — | Zero `poke()` calls; rebalanced automatically on block 2 inside `afterSwap` |

### 3. Local Anvil deployment + interactive `web/` dApp

Start Cancun-enabled Anvil in Terminal 1:

```bash
anvil --hardfork cancun
```

Deploy `PoolManager`, `LeashHook`, `Backtester`, all 3 strategies, and seed a live demo pool in Terminal 2:

```bash
export ETH_RPC_URL=http://127.0.0.1:8545
sender=$(cast rpc eth_accounts | jq -er '.[0]')
export POOL_MANAGER=$(forge create lib/v4-periphery/lib/v4-core/src/PoolManager.sol:PoolManager \
  --from "$sender" --unlocked --broadcast --json --constructor-args "$sender" | jq -er '.deployedTo')
forge script script/Deploy.s.sol --rpc-url "$ETH_RPC_URL" --sender "$sender" --unlocked --broadcast --slow
forge script script/SeedDemoPool.s.sol --rpc-url "$ETH_RPC_URL" --sender "$sender" --unlocked --broadcast --slow
```

Launch the interactive dApp (`web/` serves on `http://localhost:5173`, connects read-only to live **Unichain Sepolia (`1301`)** out of the box without a wallet, can toggle to local Anvil `31337`, and supports full MetaMask/injected `deposit`, `poke`, `setAutoRebalance`, `setGuardrails`, `migrate`, `withdraw`, `claim`, and demo swaps):

```bash
cd web
pnpm install
pnpm dev
```

### 4. Unichain Sepolia live deployment (`chainId 1301`)

Deployed live against Unichain Sepolia's canonical Uniswap v4 `PoolManager` via the canonical `CREATE2_FACTORY` (`0x4e59b44847b379578588920cA78FbF26c0B4956C`), with a seeded `LUSD / LETH` (`0.30%`, `tickSpacing 60`) demo pool where Positions `#2` (`TrailingRangeStrategy`, `[+60, +300]`, `+0.86%` over sentinel) and `#3` (`VolatilityWidthStrategy`, `[-180, +300]`, `+0.35%` over sentinel) rebalanced keeperlessly inside `_afterSwap` with zero `poke()` calls.

| Contract / Asset | Unichain Sepolia Address | Explorer |
|---|---|---|
| Canonical `PoolManager` | `0x00B036B58a818B1BC34d502D3fE730Db729e62AC` | [Uniscan](https://sepolia.uniscan.xyz/address/0x00B036B58a818B1BC34d502D3fE730Db729e62AC) |
| **`LeashHook`** | `0xEA3ef1025c43d025d7A151F09a17d563fb025040` | [Uniscan](https://sepolia.uniscan.xyz/address/0xEA3ef1025c43d025d7A151F09a17d563fb025040) |
| **`Backtester`** | `0xFC9B8817101fbb681138fC2441076195d9078Ac8` | [Uniscan](https://sepolia.uniscan.xyz/address/0xFC9B8817101fbb681138fC2441076195d9078Ac8) |
| **`HoldStrategy`** | `0xA58649669F6cD27ba7c61e77d2Fcf799388eee51` | [Uniscan](https://sepolia.uniscan.xyz/address/0xA58649669F6cD27ba7c61e77d2Fcf799388eee51) |
| **`TrailingRangeStrategy`** | `0x1F5F020AB5ac2DE55e568cc992d0Cd356607ed54` | [Uniscan](https://sepolia.uniscan.xyz/address/0x1F5F020AB5ac2DE55e568cc992d0Cd356607ed54) |
| **`VolatilityWidthStrategy`** | `0x437C175A9165f305e9302E9c9Aa79D22e6D8b21A` | [Uniscan](https://sepolia.uniscan.xyz/address/0x437C175A9165f305e9302E9c9Aa79D22e6D8b21A) |
| `DemoPoolRouter` | `0x5CbfA1d4bCCE347aB37D5f33D76F5857e093914c` | [Uniscan](https://sepolia.uniscan.xyz/address/0x5CbfA1d4bCCE347aB37D5f33D76F5857e093914c) |
| Demo `LUSD` (`currency0`) | `0x167290182755a50Df9CB018b478E65E05834aBbf` | [Uniscan](https://sepolia.uniscan.xyz/address/0x167290182755a50Df9CB018b478E65E05834aBbf) |
| Demo `LETH` (`currency1`) | `0xAd771d3ad31F23e296FD4f90D6079f6fCb9C2929` | [Uniscan](https://sepolia.uniscan.xyz/address/0xAd771d3ad31F23e296FD4f90D6079f6fCb9C2929) |

- **Demo `PoolId`:** `0x432f23a4af68e1fef78b175c6a7086dcaf71d93a056c6b72d50751dba224d329` (full manifest in [`deployments/1301.json`](deployments/1301.json))

To reproduce or redeploy on Unichain Sepolia:

```bash
# Dry-run simulation (no funds required)
WRITE_MANIFEST=false forge script script/Deploy.s.sol --rpc-url https://sepolia.unichain.org --skip-simulation

# Broadcast & seed demo pool (requires funded Unichain Sepolia keystore)
forge script script/Deploy.s.sol --rpc-url https://sepolia.unichain.org --account <keystore> --broadcast --verify --slow
forge script script/SeedDemoPool.s.sol --rpc-url https://sepolia.unichain.org --account <keystore> --broadcast --slow
```

## Tests & verification

82 tests passing across 9 Foundry suites (**99.07% lines / 97.88% statements / 90.24% branches / 98.65% functions** across `src/`; `LeashHook` runtime bytecode **22,268 B / 24,576 B**, `Backtester` **9,128 B**, `VolatilityWidthStrategy` **2,780 B**):

| Suite | Tests | Covers |
|---|---:|---|
| [`LeashHook.t.sol`](test/LeashHook.t.sol) | 32 | Telemetry ring & wraparound, deposit/CEI/EOA validation, zero-swap trailing, drift clamp, daily rate limit, TWAP-deviation spike rejection & sustained recovery, TWAP fee immunity to same-block spot manipulation, wide-range & decimal-mismatched sentinel/tie accounting, single-sided zero-amount deposit & claim, rogue & idle-parking blocks, migration, access control, `DemoPoolRouter` safety |
| [`Backtester.t.sol`](test/Backtester.t.sol) | 13 | 3-strategy `compare()`, shared benchmark, `run()` input/candidate parity, TWAP guardrail parity, gas-griefing strategy replay, unregistered candidates, `W/T/L` independence from replay window, batch caps |
| [`LeashAutoRebalance.t.sol`](test/LeashAutoRebalance.t.sol) | 9 | Keeperless `_afterSwap` execution, 1-block anti-sandwich lag, unfundable pullback isolation, cap-of-2 round-robin fairness, reverting/rogue/OOG/return-bomb gas-grief isolation, `eth_estimateGas` non-starvation, O(1) swap-and-pop queue integrity, `OnlySelf` guard |
| [`VolatilityWidthStrategy.t.sol`](test/VolatilityWidthStrategy.t.sol) | 8 | Volatile widening, calm tightening, live-vs-backtester agreement, `MIN_TICK` boundary drift, `maxDrift = 0` odd-width delta, extreme `maxWidth` safety, breakout fundability, full-tick fuzz proof of `GuardrailsLib.allows` |
| [`GuardrailsLib.t.sol`](test/GuardrailsLib.t.sol) | 7 | Boundary cases, overflow-safe `deployedEnough`, `withinTwap` checks, fuzz tests proving accepted moves respect every guardrail |
| [`LeashQuoter.t.sol`](test/LeashQuoter.t.sol) | 5 | Real `V4Quoter.quoteExactInputSingle` & `quoteExactOutputSingle` accuracy on idle pools, pools with due auto-rebalance positions, reverting & gas-griefing strategies queued, and native ETH pools |
| [`LeashNativeEth.t.sol`](test/LeashNativeEth.t.sol) | 4 | Exact ETH funding, idle ETH return, permissionless & keeperless native ETH rebalance, ETH author fee claim |
| [`StrategyComparisonDemo.t.sol`](test/StrategyComparisonDemo.t.sol) | 3 | Side-by-side 3-strategy scorecards and settled outcomes on choppy, reversal, and keeperless paths |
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

- **Unichain (Unichain Sepolia Testnet, Chain ID `1301`):**
  - `LeashHook` (`0xEA3ef1025c43d025d7A151F09a17d563fb025040`), `Backtester`, all three reference strategies, `DemoPoolRouter`, and a seeded `LUSD / LETH` pool are deployed live against Unichain Sepolia's canonical Uniswap v4 `PoolManager` (`0x00B036B58a818B1BC34d502D3fE730Db729e62AC`).
  - Unichain's 1-second block cadence pairs directly with Leash's 1-block closed-block anti-sandwich telemetry lag (`src/LeashHook.sol` `_afterSwap` & `_closedInput`), allowing confirmed keeperless rebalances to execute one block later without external keepers.
  - **Code locations:** [`deployments/1301.json`](deployments/1301.json) (live deployed addresses & seeded `poolId`), [`script/Deploy.s.sol`](script/Deploy.s.sol) (Unichain Sepolia canonical `PoolManager` default & `CREATE2_FACTORY` hook mining), [`script/SeedDemoPool.s.sol`](script/SeedDemoPool.s.sol) (live pool initialization, deposits & multi-block swaps), and [`web/src/lib/chains.ts`](web/src/lib/chains.ts) + [`web/src/generated/deployments.ts`](web/src/generated/deployments.ts) (default Unichain Sepolia `1301` network & Uniscan explorer links).

No other partner integrations.

## Credits

- Uniswap `v4-core` and `v4-periphery` (`BaseHook`, `LiquidityAmounts`, `HookMiner`, `V4Quoter`, and `Deployers`), pinned as submodules.
- `solmate` for `SafeTransferLib` and `ERC20`.
- The no-swap redeploy rule is in the spirit of passive rebalancing pioneered by Charm's Alpha Vaults.
- No code is copied from the UHI curriculum, workshops, or earlier projects.

## License

MIT

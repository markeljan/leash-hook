# Leash

**A Uniswap v4 hook where LPs lease the right to move their range to a strategy contract, on a leash.**
The strategy picks where the range sits. The LP picks how far it can go. The hook pays the strategy
only for value it adds over doing nothing, and can replay its own history on chain to score any
strategy before anyone follows it.

Built for the UHI11 Hookathon theme, *Active Management & Curation*. "Leash" is a working name.

> Status: scaffold. Core flows are implemented and tested against a real `PoolManager`.
> Not audited. Not deployed. See [Limitations](#limitations) and [Roadmap](#roadmap).

## The idea in four rules

1. **A strategy can only choose a range.** `IStrategy.nextRange(input)` returns a lower and upper
   tick. It holds no funds, is called with `staticcall`, and has no other power.
2. **The LP's guardrails decide whether that range is accepted.** Width limits, maximum drift per
   move, moves per day, and a minimum share of capital that must be working after a move.
3. **Moves never swap.** The hook pulls the liquidity and re-adds as much as the same tokens can
   fund at the new range. What does not fit stays idle for the LP. A strategy cannot trade the
   LP's tokens, so it cannot be sandwiched into a bad trade.
4. **The strategy is paid only above a "did nothing" benchmark.** On exit or migration the hook
   compares the position with what the LP's original range would be worth now, fees included,
   and the author's fee is a share of the difference. No outperformance, no fee.

## How it works

```
                 deposit(range, strategy, guardrails)
   LP ───────────────────────────────────────────────▶ LeashHook ──▶ PoolManager
                                                          │   position held per LP (own salt)
   anyone ── poke(id) ──▶ strategy.nextRange(input) ──────┤   + 1-unit sentinel at the start range
                              ▲                           │
                              │ built from                │ afterSwap
                              └──── Telemetry ring ◀──────┘ (tick, fee growth, timestamp)
                                        ▲
   Backtester.run(strategy, rails) ─────┘ replays the same ring through the same rules
```

### Telemetry

`afterSwap` writes one observation per block timestamp into a 512-slot ring: tick, timestamp, and
both global fee-growth accumulators, packed into a single storage slot. This is the only data a
strategy sees, which is what makes its decisions replayable.

Live, a strategy sees the pool **as of the last closed block**. A swap placed in the same block as
`poke` is invisible to it, so a caller cannot steer the decision by pushing the price first.

### Guardrails

| Field | Meaning |
|---|---|
| `minWidth`, `maxWidth` | Narrowest and widest range, in ticks |
| `maxDrift` | Largest shift of the range centre in one move, in ticks |
| `maxMovesPerDay` | Moves allowed per UTC day |
| `minDeployedBps` | Share of the position's value that must be in the pool after a move |

Guardrails are set per position, passed to the strategy in its input so it can size its step, and
enforced by the hook on every move. The owner can change them at any time.

### The benchmark, exactly

A range's fee growth is only tracked by the pool while its boundary ticks are initialised. When a
position is moved away, its old range can go dark and the counterfactual is lost.

Leash leaves a **sentinel**: one unit of liquidity at the LP's starting range, under its own salt.
That keeps the ticks alive, so the hook can read precisely what the original range earned for as
long as the position exists. The benchmark at any time is:

- the starting liquidity valued at today's price, plus
- the fees that range actually accrued in the pool, plus
- the idle balance the position started with.

Both sides are valued in token1 at the pool price. If the position is ahead, the author receives
`perfFeeBps` of the difference, taken pro rata from both tokens. The fee rate is fixed when the
strategy is registered and capped at 20%.

### Backtester

`Backtester.run(poolId, strategy, rails, lower, upper, window)` is a view that replays up to 512
recorded observations through any strategy. It uses the same input builder, the same guardrail
library, the same rate limit, and the same no-swap redeploy rule as the hook, and returns the
final value of the managed position against the untouched one, plus moves made and refused.

A strategy needs no deposits and no track record to be scored. Anyone can call it from a frontend.

### Reference strategies

- `HoldStrategy`: never moves. The control group.
- `TrailingRangeStrategy`: when price leaves the range, slides the range next to the price on the
  side the position's tokens can fund. After price exits upward the position is all token1, so the
  range goes just under the price and starts earning as soon as price turns.

In the test scenario (price leaves the range, then chops for four round trips) the trailing
position ends about 1.7% ahead of its benchmark and the author is paid 10% of that. On a path
where price reverses straight through and keeps going, it ends behind and the author is paid
nothing. Both are covered by tests.

## Layout

```
src/
  LeashHook.sol                    hook: telemetry, positions, guardrails, benchmark, fees
  interfaces/IStrategy.sol         the one function a strategy implements
  types/LeashTypes.sol             Guardrails, StrategyInput
  libraries/
    Telemetry.sol                  one-slot observations in a ring buffer
    GuardrailsLib.sol              the single definition of what is allowed
    RangeMath.sol                  amounts, liquidity, valuation
    StrategyInputLib.sol           builds the strategy's input, live and in replay
  lens/Backtester.sol              on-chain replay
  strategies/                      HoldStrategy, TrailingRangeStrategy
script/Deploy.s.sol                mines the hook address and deploys everything
test/                              32 tests, real PoolManager, no RPC needed
```

## Run it

Requires Foundry (developed on 1.7.1).

```bash
git submodule update --init --recursive
```

```bash
forge test
```

```bash
forge build --sizes
```

Deploy (not yet done on any network):

```bash
POOL_MANAGER=<address> forge script script/Deploy.s.sol --rpc-url <rpc> --broadcast
```

Take the `PoolManager` address for your network from the Uniswap v4 deployments page.

## Tests

| Suite | Covers |
|---|---|
| `LeashHook.t.sol` | Telemetry writes and wraparound, deposit, trailing move without price impact, drift clamp, daily rate limit, rogue strategy stopped by each guardrail, idle-parking refused, same-block price ignored, no fee when untouched, fee only on outperformance, no fee on underperformance, migration, access control |
| `Backtester.t.sol` | Hold equals benchmark, trailing beats hold on chop, guardrails applied in replay, replay agrees with the live position |
| `GuardrailsLib.t.sol` | Boundary cases and a fuzz test that every accepted move respects every limit |

## Limitations

Stated plainly, because a judge will ask.

- **The hook holds the positions.** Each LP's liquidity is separate in the `PoolManager` (own salt)
  and only the owner can withdraw, but the hook contract is the on-chain owner. "Non-custodial"
  here means no strategy, author, or admin can move funds out. There is no admin key.
- **Multi-block manipulation is bounded, not prevented.** Strategies ignore the current block, but
  someone willing to hold a distorted price across blocks can still trigger a move. The loss is
  capped by `maxDrift` and `maxMovesPerDay`. A TWAP-deviation guardrail is on the roadmap.
- **Valuation uses the spot price.** The fee calculation values both sides at the pool price at
  the moment of exit. An owner could distort it to shave the fee, at a cost to their own position.
  Using a time-weighted price from telemetry is on the roadmap.
- **The benchmark ignores the LP's own price impact.** It assumes the position is small relative
  to the pool. For a large position this slightly overstates the benchmark, which favours the LP.
- **Backtests are approximate.** Prices are taken at recorded ticks, and fees between two
  observations are credited by whether the range held the tick at each end. The same rule is
  applied to the strategy and the benchmark.
- **Backtests assume a pure strategy.** A strategy that reads outside state still works live, but
  its replay is no longer faithful.
- **Someone has to call `poke`.** It is permissionless and anyone can, but nothing calls it yet.
- **Swaps pay for telemetry.** Each swap in a new block writes one storage slot.
- **Unsupported tokens:** fee-on-transfer and rebasing tokens. Native ETH as `currency0` is
  handled in code but not yet covered by tests.
- **Full withdrawal only.** No partial exits or top-ups yet.

## Roadmap

Week 1 (to Nov 23)
- [x] Telemetry, delegation, guardrails, benchmark, performance fee, migration
- [x] Backtester and two reference strategies
- [ ] Native ETH tests, partial withdraw
- [ ] Invariant tests: a strategy can never reduce what the owner can withdraw below the no-swap value

Week 2 (to Nov 30)
- [ ] Keeperless moves: rebalance due positions inside `afterSwap`, or trigger `poke` through Reactive Network
- [ ] TWAP-deviation guardrail and TWAP valuation for fees
- [ ] Third strategy that sets width from realised volatility in the telemetry window
- [ ] Per-strategy leaderboard view: live wins and losses plus backtest score

Week 3 (to Dec 3)
- [ ] Unichain Sepolia deployment and verified addresses
- [ ] Minimal leaderboard page reading `Backtester.run`
- [ ] Demo video, 5 minutes or less, recorded voice

## Partner integrations

No partner integrations.

## Credits

- Uniswap `v4-core` and `v4-periphery` (`BaseHook`, `LiquidityAmounts`, `HookMiner`, and the
  `Deployers` test harness), pinned as submodules.
- `solmate` for `SafeTransferLib`.
- The no-swap redeploy rule is in the spirit of passive rebalancing as used by Charm's Alpha Vaults.
- No code is copied from the UHI curriculum, workshops, or earlier projects.

## License

MIT

# Leash — UHI11 Hookathon Submission Checklist

> **Deadline:** Thursday, December 3, 2026 at 11:59pm PT (`https://tally.so/r/mVNEAE` — one-shot submission).
> **Theme:** *Active Management & Curation* (*Auto-Rebalancing Hooks* & *Performance and Strategy Hooks*) · **Partner Track:** **Unichain** (sole partner integration).

---

## 1. Atrium Binary Gates

| Gate | Requirement | Status | Evidence |
|---|---|---|---|
| **Public GitHub Repo** | Public repo with clear `README.md`, runnable tests, zero secrets/PII | **PASS** | `https://github.com/markeljan/leash-hook` (`HOOKATHON_BRIEF.md` removed, `.env` / `.vercel/` / `broadcast/` / `deployments/31337.json` ignored) |
| **Demo Video** | `≤ 5:00` (target `4:15–4:25`), **HUMAN VOICE ONLY** (no AI voices), publicly viewable in incognito | **READY TO RECORD** | [`docs/DEMO_SCRIPT.md`](DEMO_SCRIPT.md) (`~4:18` storyboard) + live slide deck [`https://leash.fi/slides.html`](https://leash.fi/slides.html) |
| **Working Contracts & Tests** | Reproducible Foundry build, tests, invariants, `V4Quoter` compatibility | **PASS** | **94 tests across 12 suites** (88 offline + 6 opt-in Unichain fork tests); **99.07% line / 90.24% branch** coverage across `src/`; `LeashHook` `22,268 B / 24,576 B`; 256 invariant runs (128k calls) |
| **Live Production Frontend & Deck** | Publicly reachable, zero console/network errors | **PASS** | Live dApp [`https://leash.fi`](https://leash.fi) & slide deck [`https://leash.fi/slides.html`](https://leash.fi/slides.html) (`200 OK`, zero `eth_getLogs`, zero console/RPC errors) |
| **Partner Integrations** | Only claim live, actually integrated partners (no speculative/unshipped tracks) | **PASS** | **Unichain** ONLY — live & verified on BOTH Unichain Mainnet (`130`, Sourcify v2 + Blockscout `LeashHook` + `3/3` fork tests) and Unichain Sepolia (`1301`, Uniscan Exact Match + Sourcify v2 + Blockscout) |

---

## 2. Live URLs & Deployed Assets

- **Production dApp (Vercel `w3gpt/leash-hook`):** [`https://leash.fi`](https://leash.fi)
- **8-Slide Presentation Deck:** [`https://leash.fi/slides.html`](https://leash.fi/slides.html)
- **Standalone Architecture & Mechanism SVGs:**
  - [`https://leash.fi/graphics/architecture.svg`](https://leash.fi/graphics/architecture.svg)
  - [`https://leash.fi/graphics/sentinel-fee.svg`](https://leash.fi/graphics/sentinel-fee.svg)
  - [`https://leash.fi/graphics/guardrails-flow.svg`](https://leash.fi/graphics/guardrails-flow.svg)

### On-Chain Deployment Status

- **Unichain Mainnet (`130`) — LIVE & VERIFIED:**
  - Canonical `PoolManager`: `0x1F98400000000000000000000000000000000004` | Canonical `V4Quoter`: `0xF885781cB68A0BE66AA2AC7eDa5Fe72Bde7dA907`
  - All 5 core contracts (`LeashHook` `0xdA75B0244cF195B62fAdcce2391b65c6Ba425040`, `Backtester` `0xFC9B8817101fbb681138fC2441076195d9078Ac8`, `HoldStrategy`, `TrailingRangeStrategy`, `VolatilityWidthStrategy`) and all 3 demo helpers (`DemoPoolRouter`, `LUSD`, `LETH`) are **Sourcify v2 verified** (with `LeashHook` also Blockscout-verified), and verified live via `RUN_UNICHAIN_MAINNET_FORK=true forge test --match-contract UnichainMainnetLive -vv` (`3/3` passing).
  - Live keeperless `_afterSwap` rebalance proof (Positions `#2` & `#3`, zero `poke()`): [`0x8b582cae...94daef`](https://uniscan.xyz/tx/0x8b582cae3e521217d382149715a81387773b8e7a3fbb8f07d97878ebd594daef).
- **Unichain Sepolia (`1301`) — LIVE & VERIFIED:**
  - Canonical `PoolManager`: `0x00B036B58a818B1BC34d502D3fE730Db729e62AC` | Canonical `V4Quoter`: `0x572B9cDBcd8c2b8F3Fe849B9d250F35284455d7f`
  - All 5 core contracts (`LeashHook` `0xEA3ef1025c43d025d7A151F09a17d563fb025040`, `Backtester` `0xFC9B8817101fbb681138fC2441076195d9078Ac8`, `HoldStrategy`, `TrailingRangeStrategy`, `VolatilityWidthStrategy`) are **Uniscan Exact Match + Sourcify v2 + Blockscout verified**; all 3 demo helpers are **Sourcify v2 verified**.
  - Live keeperless `_afterSwap` rebalance proof (Positions `#2` & `#3`, zero `poke()`): [`0x7fadeb70...bff0e`](https://sepolia.uniscan.xyz/tx/0x7fadeb70fd4237f8b3d42ef827e75e7a25cb51abce2c91e51bf733ca8adbff0e).

---

## 3. Reproducible Verification Commands

```bash
# Contracts: formatting, EIP-170 runtime sizes, offline test suite (12 suites: 88 passed, 6 fork tests skipped)
forge fmt --check
forge build --sizes
forge test -vv

# Exact src/ coverage (99.07% lines / 97.88% statements / 90.24% branches / 98.65% functions)
forge coverage --ir-minimum --no-match-path "^(test|script)/" --no-match-contract LeashInvariantTest

# Live Unichain Sepolia (1301) fork verification (3/3 passed)
RUN_UNICHAIN_FORK=true forge test --match-contract UnichainSepoliaLive -vv

# Live Unichain Mainnet (130) fork verification (3/3 passed)
RUN_UNICHAIN_MAINNET_FORK=true forge test --match-contract UnichainMainnetLive -vv

# Interactive web dApp (syncs deployments/130.json & 1301.json with 1,023 passing unit tests)
cd web && pnpm sync && pnpm check && pnpm build
```

---

## 4. Final Pre-Submit Actions

- [x] Broadcast `Deploy.s.sol` + `SeedDemoPool.s.sol --slow` to Unichain Mainnet (`130`) and verify live (`deployments/130.json`, Sourcify v2 match, `3/3` fork tests).
- [ ] Record the **≤ 4:25 human-voiced demo video** following [`docs/DEMO_SCRIPT.md`](DEMO_SCRIPT.md) and [`https://leash.fi/slides.html`](https://leash.fi/slides.html).
- [ ] Upload video to YouTube (Unlisted/Public) or Loom and verify playback in a logged-out incognito window.
- [ ] Submit `https://tally.so/r/mVNEAE` before **Thu Dec 3, 2026 at 11:59pm PT** (double-check Project ID `HK-UHI11-1286`, `Unichain` sole partner checkbox, slide deck `https://leash.fi/slides.html`, frontend `https://leash.fi`, and thumbnail upload).
- [ ] Register for Demo Day (Fri Dec 11, 2026, 11:00am–12:30pm ET) at `https://luma.com/atrium-pu5d`.

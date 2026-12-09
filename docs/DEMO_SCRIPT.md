# Leash Protocol: Hookathon Demo Video Script (4:23)

> **Atrium Gate Reminders**
> - **Time limit:** ≤ 5:00 hard stop (judges stop watching). This script runs 4:23, which leaves 37 seconds for natural pauses.
> - **Voice:** Record your own voice. No AI voices (score penalty + Demo Day disqualification).
> - **Required beats:** (1) Problem, (2) How the hook works, (3) Comparison to existing solutions, (4) Live demo + code/test walkthrough.
> - **Hosting:** YouTube (Unlisted/Public) or Loom. Check the link plays in a logged-out incognito window, then submit at `tally.so/r/mVNEAE` by Thu Dec 3, 2026, 11:59pm PT.

This file is generated from `demo-director/beats.mjs` (`DEMO_META` + `BEATS`). The spoken text below is copied word for word from the beats. Change the beats first, then regenerate this file.

---

## Pre-Recording Setup (1920×1080, webcam picture-in-picture bottom-right)

The demo director drives the recording. You read each beat from the director screen and press `Space` at the end of it. The stage display then moves to the next slide, app page, explorer tab or terminal by itself.

1. **Start the director:** run `./start-demo.sh` in `demo-director/`. Put the stage window on the display you record and the director window on the other display.
2. **Deck:** `https://leash.fi/slides.html` (local: `http://localhost:5173/slides.html`). It has 8 slides.
   - Keys: `→` / `Space` / `PageDown` / `Enter` next, `←` / `PageUp` / `Backspace` previous, `Home` / `End`, digits `1` to `8` jump to a slide. There are no `F`, `D` or `G` keys.
   - Spotlights: the URL hash `#N/highlight` opens slide N and spotlights one part of it, for example `#2/vault` or `#7/hype-usdc`. A plain `#N` dims nothing.
   - Theme: the deck follows the system theme. Add `?theme=light` or `?theme=dark` before the hash to pin it for the recording.
   - Each slide's entry animation replays when you land on it.
3. **Live app:** `https://leash.fi/` on Unichain Sepolia (chain `1301`). Read-only is enough, no wallet needed.
4. **Uniscan proof:** the auto-rebalance transaction [Sepolia `0x7fadeb70...bff0e`](https://sepolia.uniscan.xyz/tx/0x7fadeb70fd4237f8b3d42ef827e75e7a25cb51abce2c91e51bf733ca8adbff0e#eventlog), Event Logs tab with the `Rebalanced` events.
5. **Terminal:** the director runs this in the repo root and streams it to the stage. Warm the Foundry cache once before recording:
   ```bash
   forge test --match-contract StrategyComparisonDemo -vv
   ```
6. **Webcam:** keep your picture in the bottom-right corner. The slides leave that corner free. There is no on-screen webcam guide.

---

## Timed Storyboard (4:23 total · 586 spoken words · 24 beats)

Timing assumes 142 spoken words per minute, plus one or two seconds on beats where the stage needs time (app navigation, the kill-switch pause, the terminal run, the final hold).

### `[0:00 – 0:16]` Slide 1: Title

**Beat 1 · Opener** (`0:00 – 0:16`, 16s)
- **Stage:** `slides.html#1` (no spotlight)
- **Cue:** Slide 1 (Title). Smile, warm pace, land "Leash Protocol".
- **Spoken:**
  > Hey, I'm Mark, and this is Leash Protocol, a Uniswap hook live on Unichain Sepolia. You hand off one job: picking your price range. You keep your tokens, and strategies earn fees only when they beat holding.

### `[0:16 – 0:44]` Slide 2: The bad choice

**Beat 2 · The bad choice: vault** (`0:16 – 0:29`, 13s)
- **Stage:** `slides.html#2/vault` (spotlight `vault`)
- **Cue:** Slide 2, spotlight the vault card.
- **Spoken:**
  > Today, liquidity providers get a bad choice. A vault like Arrakis, Gamma, or Charm holds your tokens, bots jump ahead of its trades, and it charges fees even when it loses.

**Beat 3 · The bad choice: do it yourself** (`0:29 – 0:36`, 7s)
- **Stage:** `slides.html#2/manual` (spotlight `manual`)
- **Cue:** Slide 2, spotlight the do-it-yourself card.
- **Spoken:**
  > Or do it yourself, and the price walks out of your range. Out of range earns nothing.

**Beat 4 · Leash: the range follows the price** (`0:36 – 0:44`, 8s)
- **Stage:** `slides.html#2/leash` (spotlight `leash`)
- **Cue:** Slide 2, spotlight the Leash card.
- **Spoken:**
  > Leash never holds your tokens. Your range follows the price, and fees are due only when it beats holding.

### `[0:44 – 1:10]` Slide 3: How it works

**Beat 5 · A strategy only suggests** (`0:44 – 0:53`, 9s)
- **Stage:** `slides.html#3/strategy` (spotlight `strategy`)
- **Cue:** Slide 3, spotlight step 1 (Strategy).
- **Spoken:**
  > Here's how it works. A strategy is a small read-only contract. It only suggests a range and never touches your tokens.

**Beat 6 · Your six rules decide** (`0:53 – 1:03`, 10s)
- **Stage:** `slides.html#3/rules` (spotlight `rules`)
- **Cue:** Slide 3, spotlight step 2 (Your rules). Count the six on the slide.
- **Spoken:**
  > Every move must pass six rules you set, like range width, drift, and moves per day. Fail one and the move is rejected.

**Beat 7 · Leash moves the range, no swap** (`1:03 – 1:10`, 7s)
- **Stage:** `slides.html#3/move` (spotlight `move`)
- **Cue:** Slide 3, spotlight step 3 (Leash moves the range).
- **Spoken:**
  > Then Leash moves the range. Nothing is traded, and your tokens stay in your own Uniswap position.

### `[1:10 – 1:34]` Slide 4: Fair fees

**Beat 8 · The placeholder** (`1:10 – 1:21`, 11s)
- **Stage:** `slides.html#4/placeholder` (spotlight `placeholder`)
- **Cue:** Slide 4, spotlight the placeholder line and the Deposit marker.
- **Spoken:**
  > How do authors get paid without a price oracle? At deposit, Leash leaves a tiny placeholder in your starting range. It measures what holding would have earned.

**Beat 9 · Fair fees at exit** (`1:21 – 1:34`, 13s)
- **Stage:** `slides.html#4/exit` (spotlight `exit`)
- **Cue:** Slide 4, spotlight the Exit marker, the extra gain and the three outcome cards.
- **Spoken:**
  > At exit, both are priced at the time-weighted average price. Beat the placeholder, and the author earns a share of the extra. Tie or lose, and there is no fee.

### `[1:34 – 1:55]` Slide 5: No keepers

**Beat 10 · No keeper bots: record** (`1:34 – 1:44`, 10s)
- **Stage:** `slides.html#5/record` (spotlight `record`)
- **Cue:** Slide 5, spotlight block N (records price and fees).
- **Spoken:**
  > No keeper bots. Each block, Leash records the price and fees. Strategies read finished blocks only, so tricks inside one block can't steer them.

**Beat 11 · The next swap does the work** (`1:44 – 1:55`, 11s)
- **Stage:** `slides.html#5/rebalance` (spotlight `rebalance`)
- **Cue:** Slide 5, spotlight block N+1 (a swap runs the rebalances). The last sentence hands over to the live app.
- **Spoken:**
  > On Unichain, the next swap, one second later, runs up to two rebalances. A broken strategy is skipped. Now let's see it live on Unichain Sepolia.

### `[1:55 – 2:53]` Live app on Unichain Sepolia (leash.fi)

**Beat 12 · leash.fi overview** (`1:55 – 2:05`, 10s)
- **Stage:** leash.fi, app action `overview`
- **Cue:** Auto-switch to leash.fi, spotlight the live Unichain Sepolia stats bar.
- **Spoken:**
  > This is leash dot fi. Up top are the live price, the time-weighted average price, the rebalance queue, and our verified contracts.

**Beat 13 · Backtest before you deposit** (`2:05 – 2:16`, 11s)
- **Stage:** leash.fi, app action `compare_open`
- **Cue:** Auto-navigate to leash.fi/compare, frame the on-chain backtest results.
- **Spoken:**
  > Before you deposit, our backtester replays three strategies on recent real blocks, with the same safety rules and pricing as the live hook.

**Beat 14 · Kill switch** (`2:16 – 2:27`, 11s)
- **Stage:** leash.fi, app action `compare_killswitch`
- **Cue:** Auto-set moves per day = 0 on /compare. PAUSE 2s at the end so judges see 0.00% PnL.
- **Spoken:**
  > Here's your kill switch. Set moves per day to zero, and every move is rejected. The strategy's gain drops to zero.

**Beat 15 · Reset restores the gain** (`2:27 – 2:31`, 4s)
- **Stage:** leash.fi, app action `compare_reset`
- **Cue:** Auto-click Reset on /compare, hold about 1.5s while PnL restores.
- **Spoken:**
  > Hit reset, and the gain comes back.

**Beat 16 · Open a position, visually** (`2:31 – 2:42`, 11s)
- **Stage:** leash.fi, app action `deposit_builder`
- **Cue:** Auto-navigate to /deposit, spotlight the range builder, then tap the Volatility adaptive preset so the rules diagram redraws.
- **Spoken:**
  > Opening a position is visual. Drag the range over real pool history, pick a preset, and watch every rule redraw in live dollars.

**Beat 17 · Position two beside its placeholder** (`2:42 – 2:53`, 11s)
- **Stage:** leash.fi, app action `positions`
- **Cue:** Auto-navigate to leash.fi/positions, spotlight seeded Position #2 (Trailing Range).
- **Spoken:**
  > On Positions, position two runs Trailing Range next to its placeholder. It's beating holding, and the author earns ten percent of the extra gain.

### `[2:53 – 3:02]` Uniscan proof

**Beat 18 · Uniscan proof** (`2:53 – 3:02`, 9s)
- **Stage:** Uniscan Sepolia tx, action `eventlog`
- **Cue:** Auto-switch to Uniscan Sepolia tx 0x7fadeb70...bff0e, Event Logs tab showing Rebalanced.
- **Spoken:**
  > On Uniscan, one ordinary swap triggered these rebalance events by itself. No keeper bots needed.

### `[3:02 – 3:23]` Terminal: live Foundry test run

**Beat 19 · Live test run, sharp reversal** (`3:02 – 3:14`, 12s)
- **Stage:** Stage Terminal, action `run_demo_test`
- **Cue:** Display 1 auto-switches to Stage Terminal and streams the real forge test run (StrategyComparisonDemo).
- **Spoken:**
  > Now our strategy comparison test. On a sharp price reversal, Trailing Range loses and earns no fee. Volatility Width widens and finishes ahead.

**Beat 20 · Price manipulation defense** (`3:14 – 3:23`, 9s)
- **Stage:** Stage Terminal, action `highlight_results`
- **Cue:** Stage Terminal highlights the flash-spike block line and the same-block spot-jump fee-intact line.
- **Spoken:**
  > The manipulation tests pass too. A one-block price spike is blocked, and a last-second price jump can't change the author's fee.

### `[3:23 – 3:34]` Slide 6: Tested end to end

**Beat 21 · Tested end to end** (`3:23 – 3:34`, 11s)
- **Stage:** `slides.html#6` (no spotlight)
- **Cue:** Auto-switch back to Slide 6 (four stat tiles: 94, 99%, 128,000, 22,268). The size tile is shown, not spoken.
- **Spoken:**
  > By the numbers: ninety-four Foundry tests, ninety-nine percent line coverage, ninety percent branch coverage, and a hundred twenty-eight thousand random calls.

### `[3:34 – 4:09]` Slide 7: Real pools, real numbers

**Beat 22 · Real pools: ETH / USDT0** (`3:34 – 3:54`, 20s)
- **Stage:** `slides.html#7/eth-usdt0` (spotlight `eth-usdt0`)
- **Cue:** Slide 7, spotlight the ETH / USD₮0 panel: hold -11.43%, modeled vault -9.31%, Leash (Volatility Width) -6.99% (+4.44 pts vs holding).
- **Spoken:**
  > We replayed two real positions from real Unichain mainnet pools, at actual size, net of all fees. In the ETH pool, price fell about thirteen percent. Holding lost over eleven percent, a modeled vault about nine, and Leash with Volatility Width about seven, so the author earned a fee.

**Beat 23 · Real pools: HYPE / USDC** (`3:54 – 4:09`, 15s)
- **Stage:** `slides.html#7/hype-usdc` (spotlight `hype-usdc`)
- **Cue:** Slide 7, spotlight the HYPE / USDC panel: hold +8.05%, Leash (Trailing Range) +4.95% ($0.00 author fee), modeled vault +1.90% ($1.25 fee). Say it plainly: Leash trailed holding here.
- **Spoken:**
  > In the HYPE pool, holding won with about eight percent. Leash with Trailing Range gained about five, behind holding, so the author earned nothing. The modeled vault gained under two percent and still charged its fee.

### `[4:09 – 4:23]` Slide 8: Close and links

**Beat 24 · Closer** (`4:09 – 4:23`, 14s)
- **Stage:** `slides.html#8` (no spotlight)
- **Cue:** Slide 8 (Close and links). Calm smile, hold 2s before stopping capture.
- **Spoken:**
  > That's Leash Protocol. Hand off your range. Keep your tokens. No forced swaps, no keeper bots, no outside oracles. Open source and live on Unichain Sepolia. Thanks for watching.

---

## Numbers used in the script

- **Slide 6:** 94 Foundry tests, 99.07% line and 90.24% branch coverage, 128,000 random calls in 256 invariant runs, 22,268 bytes of hook code under the 24,576 limit.
- **Slide 7, ETH / USD₮0 0.05%** (real position 2489257, $222.21 at the start, price -12.83% over 397 hours): holding -11.43%, modeled vault -9.31%, Leash (Volatility Width strategy) -6.99%. Leash ends 4.44 points ahead of holding and 2.32 ahead of the vault. Author fee $1.09.
- **Slide 7, HYPE / USDC 0.05%** (real position 2486906, $112.26 at the start, price -2.04% over 360 hours): holding +8.05%, Leash (Trailing Range strategy) +4.95%, modeled vault +1.90%. Leash ends 3.10 points behind holding, so the author fee is $0.00. The modeled vault ends 3.05 points below Leash and charges $1.25.
- Each pool shows the Leash strategy that did best there. The other one did worse: Trailing Range -11.09% in the ETH pool, Volatility Width +3.53% in the HYPE pool.
- The vault line is a model, and the backtests use real Unichain mainnet pool data. Everything else in the demo runs on Unichain Sepolia.
- Source: `demo-director/backtest-data/slide-data.json`.

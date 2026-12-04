import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { DEFAULT_GUARDRAILS, GUARDRAIL_PRESETS } from '../lib/guardrails';
import {
  applySandboxPreset,
  centerSandboxOn,
  clearDepositPreset,
  clearPinnedPositions,
  DEFAULT_SANDBOX,
  dropPinsOutside,
  getLeashState,
  handOffToDeposit,
  pinPosition,
  pinScopeOf,
  resetLeashStore,
  resetSandbox,
  setSandbox,
  setSandboxRail,
  togglePinnedPosition,
  updateSandbox,
  useDepositPreset,
  usePinnedIds,
  useSandbox,
  useSandboxRange,
} from './store';

const HOOK_A = '0xEA3ef1025c43d025d7A151F09a17d563fb025040';
const HOOK_B = '0x1F5F00000000000000000000000000000000ed54';
const SCOPE_A = pinScopeOf({ chainId: 1301, leashHook: HOOK_A });
const SCOPE_B = pinScopeOf({ chainId: 31337, leashHook: HOOK_A });

beforeEach(() => {
  resetLeashStore();
});

afterEach(() => {
  cleanup();
});

describe('defaults', () => {
  test('the sandbox starts where the old app started it', () => {
    expect(DEFAULT_SANDBOX).toEqual({
      rails: {
        minWidth: 120,
        maxWidth: 600,
        maxDrift: 600,
        maxMovesPerDay: 4,
        minDeployedBps: 5000,
        maxTwapDeviation: 400,
      },
      tickLower: -120,
      tickUpper: 120,
      window: 64,
    });
    expect(getLeashState().sandbox).toBe(DEFAULT_SANDBOX);
  });

  test('no preset and no pins', () => {
    expect(getLeashState().depositPreset).toBeNull();
    expect(getLeashState().pinnedIds).toEqual([]);
  });
});

describe('sandbox edits', () => {
  test('updateSandbox changes only the given fields', () => {
    updateSandbox({ window: 100 });
    expect(getLeashState().sandbox).toEqual({ ...DEFAULT_SANDBOX, window: 100 });
    updateSandbox({ tickLower: -240, tickUpper: 240 });
    expect(getLeashState().sandbox).toEqual({
      ...DEFAULT_SANDBOX,
      window: 100,
      tickLower: -240,
      tickUpper: 240,
    });
  });

  test('setSandbox takes a value or an updater', () => {
    setSandbox({ ...DEFAULT_SANDBOX, window: 2 });
    setSandbox((current) => ({ ...current, window: current.window + 1 }));
    expect(getLeashState().sandbox.window).toBe(3);
  });

  test('a plain rule only changes itself', () => {
    setSandboxRail('maxMovesPerDay', 9);
    expect(getLeashState().sandbox.rails).toEqual({ ...DEFAULT_GUARDRAILS, maxMovesPerDay: 9 });
    // The defaults object itself is never written to.
    expect(DEFAULT_GUARDRAILS.maxMovesPerDay).toBe(4);
  });

  test('raising the narrowest width above the widest raises the widest too', () => {
    setSandboxRail('minWidth', 900);
    expect(getLeashState().sandbox.rails.minWidth).toBe(900);
    expect(getLeashState().sandbox.rails.maxWidth).toBe(900);
  });

  test('raising the narrowest width below the widest leaves the widest alone', () => {
    setSandboxRail('minWidth', 300);
    expect(getLeashState().sandbox.rails.maxWidth).toBe(600);
  });

  test('lowering the widest width below the narrowest lowers the narrowest too', () => {
    setSandboxRail('maxWidth', 60);
    expect(getLeashState().sandbox.rails.maxWidth).toBe(60);
    expect(getLeashState().sandbox.rails.minWidth).toBe(60);
  });

  test('couple: false writes the one value', () => {
    setSandboxRail('minWidth', 900, { couple: false });
    expect(getLeashState().sandbox.rails.minWidth).toBe(900);
    expect(getLeashState().sandbox.rails.maxWidth).toBe(600);
  });

  test('a preset replaces rules and range and keeps the history window', () => {
    updateSandbox({ window: 30 });
    const preset = GUARDRAIL_PRESETS[GUARDRAIL_PRESETS.length - 1];
    if (!preset) throw new Error('no presets');
    applySandboxPreset(preset);
    expect(getLeashState().sandbox).toEqual({
      rails: preset.rails,
      tickLower: preset.tickLower,
      tickUpper: preset.tickUpper,
      window: 30,
    });
  });

  test('reset goes back to the defaults, window included', () => {
    updateSandbox({ window: 30, tickLower: 0 });
    setSandboxRail('maxDrift', 60);
    resetSandbox();
    expect(getLeashState().sandbox).toBe(DEFAULT_SANDBOX);
  });

  test('centring keeps the width, snaps to the spacing and only moves the range', () => {
    updateSandbox({ tickLower: -120, tickUpper: 120, window: 30 });
    // Golden vector: clampCenteredRange(310, 240, 60, 120, 600) => [180, 420].
    centerSandboxOn(310, 60);
    expect(getLeashState().sandbox).toEqual({
      ...DEFAULT_SANDBOX,
      tickLower: 180,
      tickUpper: 420,
      window: 30,
    });
    // Golden vector: clampCenteredRange(-310, 240, 60, 120, 600) => [-420, -180].
    centerSandboxOn(-310, 60);
    expect(getLeashState().sandbox.tickLower).toBe(-420);
    expect(getLeashState().sandbox.tickUpper).toBe(-180);
  });

  test('centring clamps the width to the width limits', () => {
    // Golden vector: clampCenteredRange(310, 1200, 60, 120, 600) => [0, 600].
    updateSandbox({ tickLower: -600, tickUpper: 600 });
    centerSandboxOn(310, 60);
    expect(getLeashState().sandbox.tickLower).toBe(0);
    expect(getLeashState().sandbox.tickUpper).toBe(600);
  });

  test('a tick spacing of 0 falls back to 60', () => {
    centerSandboxOn(310, 0);
    expect(getLeashState().sandbox.tickLower).toBe(180);
    expect(getLeashState().sandbox.tickUpper).toBe(420);
  });
});

describe('Compare hands a preset to Open a position', () => {
  test('with no argument it copies the sandbox rules and range, not the window', () => {
    updateSandbox({ tickLower: -240, tickUpper: 240, window: 30 });
    setSandboxRail('maxMovesPerDay', 2);
    const preset = handOffToDeposit();
    expect(preset).toEqual({
      rails: { ...DEFAULT_GUARDRAILS, maxMovesPerDay: 2 },
      tickLower: -240,
      tickUpper: 240,
      version: 1,
    });
    expect(getLeashState().depositPreset).toBe(preset);
  });

  test('the rules are a copy: later sandbox edits do not reach the preset', () => {
    const preset = handOffToDeposit();
    expect(preset.rails).not.toBe(getLeashState().sandbox.rails);
    setSandboxRail('maxDrift', 60);
    expect(getLeashState().depositPreset?.rails.maxDrift).toBe(600);
  });

  test('handing over the same values again still gives a new version', () => {
    const first = handOffToDeposit();
    const second = handOffToDeposit();
    expect(second.version).toBe(first.version + 1);
    expect(second).not.toBe(first);
    expect({ ...second, version: 0 }).toEqual({ ...first, version: 0 });
  });

  test('an explicit source is handed over instead of the sandbox', () => {
    const rails = { ...DEFAULT_GUARDRAILS, minWidth: 60 };
    const preset = handOffToDeposit({ rails, tickLower: 60, tickUpper: 180 });
    expect(preset).toEqual({ rails, tickLower: 60, tickUpper: 180, version: 1 });
    expect(getLeashState().sandbox).toBe(DEFAULT_SANDBOX);
  });

  test('a version is never reused, also not after the preset was cleared', () => {
    expect(handOffToDeposit().version).toBe(1);
    clearDepositPreset();
    expect(getLeashState().depositPreset).toBeNull();
    expect(handOffToDeposit().version).toBe(2);
  });

  test('useDepositPreset follows the store', () => {
    const { result } = renderHook(() => useDepositPreset());
    expect(result.current).toBeNull();
    act(() => {
      handOffToDeposit();
    });
    expect(result.current?.version).toBe(1);
  });
});

describe('pinned positions', () => {
  test('the scope is the chain and the hook, whatever the letter case', () => {
    expect(SCOPE_A).toBe(`1301:${HOOK_A.toLowerCase()}`);
    expect(pinScopeOf({ chainId: 1301, leashHook: HOOK_A.toLowerCase() as `0x${string}` })).toBe(
      SCOPE_A,
    );
    expect(pinScopeOf({ chainId: 1301, leashHook: HOOK_B })).not.toBe(SCOPE_A);
  });

  test('the newest pin comes first and a pinned id is not pinned twice', () => {
    pinPosition(SCOPE_A, 3n);
    pinPosition(SCOPE_A, 7n);
    pinPosition(SCOPE_A, 3n);
    expect(getLeashState().pinnedIds).toEqual([7n, 3n]);
  });

  test('toggle pins when not pinned and unpins when pinned', () => {
    togglePinnedPosition(SCOPE_A, 3n);
    togglePinnedPosition(SCOPE_A, 7n);
    expect(getLeashState().pinnedIds).toEqual([7n, 3n]);
    togglePinnedPosition(SCOPE_A, 3n);
    expect(getLeashState().pinnedIds).toEqual([7n]);
  });

  test('clear removes every pin', () => {
    pinPosition(SCOPE_A, 3n);
    clearPinnedPositions(SCOPE_A);
    expect(getLeashState().pinnedIds).toEqual([]);
  });

  test('pins of one network are not seen on another', () => {
    pinPosition(SCOPE_A, 3n);
    const onA = renderHook(() => usePinnedIds(SCOPE_A));
    const onB = renderHook(() => usePinnedIds(SCOPE_B));
    expect(onA.result.current).toEqual([3n]);
    expect(onB.result.current).toEqual([]);
  });

  test('the first pin on another network starts a new list', () => {
    pinPosition(SCOPE_A, 3n);
    pinPosition(SCOPE_B, 9n);
    expect(getLeashState().pinScope).toBe(SCOPE_B);
    expect(getLeashState().pinnedIds).toEqual([9n]);
  });

  test('toggling on another network does not unpin by the old list', () => {
    pinPosition(SCOPE_A, 3n);
    togglePinnedPosition(SCOPE_B, 3n);
    expect(getLeashState().pinScope).toBe(SCOPE_B);
    expect(getLeashState().pinnedIds).toEqual([3n]);
  });

  test('dropPinsOutside forgets the pins of another scope for good', () => {
    pinPosition(SCOPE_A, 3n);
    dropPinsOutside(SCOPE_A);
    expect(getLeashState().pinnedIds).toEqual([3n]);
    dropPinsOutside(SCOPE_B);
    expect(getLeashState().pinnedIds).toEqual([]);
    dropPinsOutside(SCOPE_A);
    const back = renderHook(() => usePinnedIds(SCOPE_A));
    expect(back.result.current).toEqual([]);
  });

  test('usePinnedIds returns the same array until the pins change', () => {
    pinPosition(SCOPE_A, 3n);
    const { result, rerender } = renderHook(() => usePinnedIds(SCOPE_A));
    const first = result.current;
    act(() => {
      updateSandbox({ window: 30 });
    });
    rerender();
    expect(result.current).toBe(first);
    const empty = renderHook(() => usePinnedIds(SCOPE_B));
    const emptyFirst = empty.result.current;
    empty.rerender();
    expect(empty.result.current).toBe(emptyFirst);
  });
});

describe('selector hooks', () => {
  test('useSandbox follows the store', () => {
    const { result } = renderHook(() => useSandbox());
    expect(result.current).toBe(DEFAULT_SANDBOX);
    act(() => {
      updateSandbox({ window: 30 });
    });
    expect(result.current.window).toBe(30);
  });

  test('useSandboxRange only changes when the range does', () => {
    const { result } = renderHook(() => useSandboxRange());
    const first = result.current;
    expect(first).toEqual({ tickLower: -120, tickUpper: 120 });
    act(() => {
      updateSandbox({ window: 30 });
      setSandboxRail('maxDrift', 60);
    });
    expect(result.current).toBe(first);
    act(() => {
      updateSandbox({ tickUpper: 240 });
    });
    expect(result.current).toEqual({ tickLower: -120, tickUpper: 240 });
  });
});

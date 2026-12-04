import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import type { DeploymentManifest } from '../generated/deployments';
import {
  clampCenteredRange,
  DEFAULT_GUARDRAILS,
  type GuardrailPreset,
  type GuardrailsConfig,
} from '../lib/guardrails';

/**
 * App state that more than one screen reads. It is what the old `App` component kept in
 * `useState` and passed down as props (the comparison sandbox and the deposit preset), plus
 * the pinned position ids so that every screen asks for the same positions.
 *
 * The old `refreshNonce` is gone: "refresh everything" is `refreshAll()` from `src/data`
 * (react-query invalidation), which refetches the same queries without changing their keys.
 *
 * Nothing here is persisted, as before: a reload starts from the defaults.
 */

/** The comparison sandbox: the rules and starting range the replay runs with. */
export interface SandboxState {
  rails: GuardrailsConfig;
  tickLower: number;
  tickUpper: number;
  /** How many closed-block observations the replay covers. */
  window: number;
}

/** Settings handed from Compare to Open a position. `version` goes up on every hand-off. */
export interface DepositPreset {
  rails: GuardrailsConfig;
  tickLower: number;
  tickUpper: number;
  version: number;
}

export const DEFAULT_SANDBOX: SandboxState = {
  rails: DEFAULT_GUARDRAILS,
  tickLower: -120,
  tickUpper: 120,
  window: 64,
};

export interface LeashState {
  sandbox: SandboxState;
  depositPreset: DepositPreset | null;
  /** The network and hook the pins belong to: `${chainId}:${leashHook}`. */
  pinScope: string;
  /** Pinned position ids, most recently pinned first. */
  pinnedIds: readonly bigint[];
}

const INITIAL_STATE: LeashState = {
  sandbox: DEFAULT_SANDBOX,
  depositPreset: null,
  pinScope: '',
  pinnedIds: [],
};

export const useLeashStore = create<LeashState>()(() => INITIAL_STATE);

/** The state outside React (event handlers in plain modules, tests). */
export function getLeashState(): LeashState {
  return useLeashStore.getState();
}

/** The version of the last hand-off. Never reused, also not after `clearDepositPreset()`. */
let lastPresetVersion = 0;

/** Back to the defaults. For tests. */
export function resetLeashStore(): void {
  lastPresetVersion = 0;
  useLeashStore.setState(INITIAL_STATE, true);
}

// ---- sandbox -----------------------------------------------------------------------------------

/** Replace the sandbox, or derive the next one from the current one. */
export function setSandbox(next: SandboxState | ((current: SandboxState) => SandboxState)): void {
  useLeashStore.setState((state) => ({
    sandbox: typeof next === 'function' ? next(state.sandbox) : next,
  }));
}

/** Change some top-level sandbox fields (`tickLower`, `tickUpper`, `window`, `rails`). */
export function updateSandbox(patch: Partial<SandboxState>): void {
  setSandbox((current) => ({ ...current, ...patch }));
}

/**
 * Change one rule. The two width limits push each other, as the old sliders did: raising the
 * narrowest width above the widest raises the widest too, and lowering the widest below the
 * narrowest lowers the narrowest. Pass `couple: false` for a plain write.
 */
export function setSandboxRail(
  key: keyof GuardrailsConfig,
  value: number,
  options: { couple?: boolean } = {},
): void {
  const couple = options.couple ?? true;
  setSandbox((current) => {
    const rails: GuardrailsConfig = { ...current.rails, [key]: value };
    if (couple && key === 'minWidth') rails.maxWidth = Math.max(current.rails.maxWidth, value);
    if (couple && key === 'maxWidth') rails.minWidth = Math.min(current.rails.minWidth, value);
    return { ...current, rails };
  });
}

/** Apply a preset: its rules and starting range. The history window is kept. */
export function applySandboxPreset(
  preset: Pick<GuardrailPreset, 'rails' | 'tickLower' | 'tickUpper'>,
): void {
  setSandbox((current) => ({
    ...current,
    rails: preset.rails,
    tickLower: preset.tickLower,
    tickUpper: preset.tickUpper,
  }));
}

/** Back to the default rules, range and a 64-observation window. */
export function resetSandbox(): void {
  setSandbox(DEFAULT_SANDBOX);
}

/**
 * Centre the starting range on a tick, keeping its width (snapped to the tick spacing and
 * clamped to the width limits). Only the two range ticks change.
 */
export function centerSandboxOn(tick: number, tickSpacing: number): void {
  setSandbox((current) => {
    const next = clampCenteredRange(
      tick,
      current.tickUpper - current.tickLower,
      tickSpacing || 60,
      current.rails.minWidth,
      current.rails.maxWidth,
    );
    return { ...current, tickLower: next.tickLower, tickUpper: next.tickUpper };
  });
}

// ---- Compare -> Open a position ----------------------------------------------------------------

/**
 * Hand rules and a starting range to the Open a position screen. With no argument it copies
 * the current sandbox. `version` goes up every time, so handing over the same values again
 * re-applies them even after the user edited the form.
 */
export function handOffToDeposit(
  source?: Pick<SandboxState, 'rails' | 'tickLower' | 'tickUpper'>,
): DepositPreset {
  const from = source ?? useLeashStore.getState().sandbox;
  lastPresetVersion += 1;
  const preset: DepositPreset = {
    rails: { ...from.rails },
    tickLower: from.tickLower,
    tickUpper: from.tickUpper,
    version: lastPresetVersion,
  };
  useLeashStore.setState({ depositPreset: preset });
  return preset;
}

/** Forget the handed-over settings (the next visit to Open a position starts from defaults). */
export function clearDepositPreset(): void {
  useLeashStore.setState({ depositPreset: null });
}

// ---- pinned positions --------------------------------------------------------------------------

const NO_PINS: readonly bigint[] = [];

/** The scope pins belong to. They are dropped when the network or the hook changes. */
export function pinScopeOf(manifest: Pick<DeploymentManifest, 'chainId' | 'leashHook'>): string {
  return `${manifest.chainId}:${manifest.leashHook.toLowerCase()}`;
}

function pinsIn(state: LeashState, scope: string): readonly bigint[] {
  return state.pinScope === scope ? state.pinnedIds : NO_PINS;
}

/** Pin a position to the top of the list. Already pinned: nothing changes. */
export function pinPosition(scope: string, id: bigint): void {
  useLeashStore.setState((state) => {
    const current = pinsIn(state, scope);
    if (current.some((pinned) => pinned === id)) return { pinScope: scope, pinnedIds: current };
    return { pinScope: scope, pinnedIds: [id, ...current] };
  });
}

/** Pin when not pinned, unpin when pinned. */
export function togglePinnedPosition(scope: string, id: bigint): void {
  useLeashStore.setState((state) => {
    const current = pinsIn(state, scope);
    const pinned = current.some((candidate) => candidate === id);
    return {
      pinScope: scope,
      pinnedIds: pinned ? current.filter((candidate) => candidate !== id) : [id, ...current],
    };
  });
}

/**
 * Drop the pins of another network or hook for good, as the old positions panel did when
 * either changed. `<NetworkProvider>` calls this; screens never need to.
 */
export function dropPinsOutside(scope: string): void {
  if (useLeashStore.getState().pinScope === scope) return;
  useLeashStore.setState({ pinScope: scope, pinnedIds: NO_PINS });
}

/** Remove every pin ("Clear pins"). */
export function clearPinnedPositions(scope: string): void {
  useLeashStore.setState({ pinScope: scope, pinnedIds: NO_PINS });
}

// ---- selector hooks (every one returns a primitive, a stored reference, or uses useShallow) -----

/** The whole sandbox. The reference only changes when the sandbox changes. */
export function useSandbox(): SandboxState {
  return useLeashStore((state) => state.sandbox);
}

/** Just the starting range of the sandbox (the lime band on the Overview chart). */
export function useSandboxRange(): { tickLower: number; tickUpper: number } {
  return useLeashStore(
    useShallow((state) => ({
      tickLower: state.sandbox.tickLower,
      tickUpper: state.sandbox.tickUpper,
    })),
  );
}

/** The settings handed over from Compare, or null. */
export function useDepositPreset(): DepositPreset | null {
  return useLeashStore((state) => state.depositPreset);
}

/** The pinned position ids of a scope, most recently pinned first. */
export function usePinnedIds(scope: string): readonly bigint[] {
  return useLeashStore((state) => pinsIn(state, scope));
}

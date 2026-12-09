import { create } from 'zustand';
import type { GuardrailPreset, GuardrailsConfig } from '../../lib/guardrails';
import type { StrategyKey } from '../../lib/strategies';
import { type DepositPreset, getLeashState, useDepositPreset } from '../../state';
import { DEFAULT_DEPOSIT_FORM, type DepositFormState } from './model';

/**
 * The form of "Open a position". The old app was one page, so what you had typed stayed while
 * you looked at the comparison and came back; with routes the form would be lost on every
 * visit, so it lives here, outside the page. Nothing is persisted: a reload starts from the
 * defaults, as before.
 *
 * Compare hands over rules and a range (`depositPreset` in `src/state`). They are taken once
 * per hand-off (its `version`), and only those three things: strategy, amounts and the
 * automatic switch are left alone.
 */
export interface DepositDraft {
  form: DepositFormState;
  /** `version` of the last hand-off taken. 0: none yet. */
  presetVersion: number;
  /** The rules and range on screen are the ones handed over, untouched since. */
  fromCompare: boolean;
  /** What the last deposit sent was opened with, for the success notice. */
  submitted: { strategyKey: StrategyKey; autoRebalance: boolean } | null;
}

export const INITIAL_DRAFT: DepositDraft = {
  form: DEFAULT_DEPOSIT_FORM,
  presetVersion: 0,
  fromCompare: false,
  submitted: null,
};

/** The draft with a hand-off that has not been taken yet applied on top. Pure. */
export function resolveDraft(draft: DepositDraft, preset: DepositPreset | null): DepositDraft {
  if (!preset || preset.version === draft.presetVersion) return draft;
  return {
    ...draft,
    presetVersion: preset.version,
    fromCompare: true,
    form: {
      ...draft.form,
      rails: preset.rails,
      tickLower: preset.tickLower,
      tickUpper: preset.tickUpper,
    },
  };
}

const useDraftStore = create<DepositDraft>(() => INITIAL_DRAFT);

/** The form as it is on screen: the stored draft plus a hand-off from Compare not taken yet. */
export function useDepositDraft(): DepositDraft {
  const draft = useDraftStore();
  const preset = useDepositPreset();
  return resolveDraft(draft, preset);
}

export function getDepositDraft(): DepositDraft {
  return resolveDraft(useDraftStore.getState(), getLeashState().depositPreset);
}

/** Every change starts from the resolved draft, so an edit never loses a fresh hand-off. */
function change(next: (draft: DepositDraft) => DepositDraft): void {
  useDraftStore.setState(next(getDepositDraft()), true);
}

function changeForm(patch: Partial<DepositFormState>, keepsCompareMark: boolean): void {
  change((draft) => ({
    ...draft,
    fromCompare: keepsCompareMark ? draft.fromCompare : false,
    form: { ...draft.form, ...patch },
  }));
}

export function setStrategy(strategyKey: StrategyKey): void {
  changeForm({ strategyKey }, true);
}

export function setAmount(token: 0 | 1, text: string): void {
  changeForm(token === 0 ? { amount0: text } : { amount1: text }, true);
}

export function setBothAmounts(text: string): void {
  changeForm({ amount0: text, amount1: text }, true);
}

export function setAutoRebalance(autoRebalance: boolean): void {
  changeForm({ autoRebalance }, true);
}

/** Editing the range or a rule ends "Copied from your comparison". */
export function setTick(side: 'lower' | 'upper', tick: number): void {
  changeForm(side === 'lower' ? { tickLower: tick } : { tickUpper: tick }, false);
}

/** Both sides at once (a drag of the band, "Center on price", "Narrower", "Wider"). */
export function setRange(tickLower: number, tickUpper: number): void {
  changeForm({ tickLower, tickUpper }, false);
}

export function setRail(key: keyof GuardrailsConfig, value: number): void {
  change((draft) => ({
    ...draft,
    fromCompare: false,
    form: { ...draft.form, rails: { ...draft.form.rails, [key]: value } },
  }));
}

/** A preset sets the rules and the starting range, as it does in Compare. */
export function applyPreset(preset: GuardrailPreset): void {
  changeForm(
    { rails: preset.rails, tickLower: preset.tickLower, tickUpper: preset.tickUpper },
    false,
  );
}

export function markSubmitted(): void {
  change((draft) => ({
    ...draft,
    submitted: {
      strategyKey: draft.form.strategyKey,
      autoRebalance: draft.form.autoRebalance,
    },
  }));
}

/** Tests: back to the defaults. */
export function resetDepositDraft(): void {
  useDraftStore.setState(INITIAL_DRAFT, true);
}

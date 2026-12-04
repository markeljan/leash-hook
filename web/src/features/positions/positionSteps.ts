/**
 * Every on-chain write of the My positions screen, as pure functions: what was chosen and the
 * network's manifest in, a run for the transaction runner out. All six calls go to LeashHook
 * with no value and no gas override, exactly as the old panel sent them.
 */
import type { Address } from 'viem';
import { contractCall, type RunTransactionOptions, type TxStep } from '../../data';
import { leashHookAbi } from '../../generated/abis';
import type { DeploymentManifest } from '../../generated/deployments';
import { isNonZeroAddress } from '../../lib/format';
import type { GuardrailsConfig } from '../../lib/guardrails';
import { STRATEGY_META, type StrategyKey } from '../../lib/strategies';

/** What `useTransaction('positions').run` takes, with the key and the steps always set. */
export interface PositionRun extends RunTransactionOptions {
  key: string;
  steps: readonly TxStep[];
  successMessage: string;
}

export type PositionActionKind = 'poke' | 'auto' | 'rails' | 'migrate' | 'withdraw' | 'claim';

/** The runner key of an action on one position ("poke-<id>"): which button gets the spinner. */
export function positionActionKey(kind: Exclude<PositionActionKind, 'claim'>, id: bigint): string {
  return `${kind}-${id.toString()}`;
}

/** The runner key of a fee claim ("claim-LETH"). */
export function claimActionKey(symbol: string): string {
  return `claim-${symbol}`;
}

/** Splits a runner key back into the action and the position it belongs to. */
export function parsePositionActionKey(
  key: string | null | undefined,
): { kind: PositionActionKind; subject: string } | null {
  if (!key) return null;
  const cut = key.indexOf('-');
  if (cut <= 0) return null;
  const kind = key.slice(0, cut);
  if (
    kind !== 'poke' &&
    kind !== 'auto' &&
    kind !== 'rails' &&
    kind !== 'migrate' &&
    kind !== 'withdraw' &&
    kind !== 'claim'
  ) {
    return null;
  }
  return { kind, subject: key.slice(cut + 1) };
}

/** True when a runner key was started by an action on position `id`. */
export function isActionOnPosition(key: string | null | undefined, id: bigint): boolean {
  const parsed = parsePositionActionKey(key);
  return parsed !== null && parsed.kind !== 'claim' && parsed.subject === id.toString();
}

/** "Rebalance now": `poke(id)`. Open to everyone, never blocked by the preview. */
export function pokeRun(manifest: DeploymentManifest, id: bigint): PositionRun {
  return {
    key: positionActionKey('poke', id),
    successMessage: `Position #${id.toString()} was rebalanced.`,
    steps: [
      {
        id: 'poke',
        label: `Rebalance position #${id.toString()}`,
        doneLabel: `Position #${id.toString()} rebalanced`,
        call: contractCall({
          address: manifest.leashHook,
          abi: leashHookAbi,
          functionName: 'poke',
          args: [id],
        }),
      },
    ],
  };
}

/** Autopilot on or off: `setAutoRebalance(id, !current)`. Owner only. */
export function autoRebalanceRun(
  manifest: DeploymentManifest,
  position: { id: bigint; autoRebalance: boolean },
): PositionRun {
  const id = position.id.toString();
  const turningOn = !position.autoRebalance;
  return {
    key: positionActionKey('auto', position.id),
    successMessage: turningOn
      ? `Autopilot is on for position #${id}.`
      : `Autopilot is paused for position #${id}.`,
    steps: [
      {
        id: 'auto',
        label: turningOn
          ? `Turn on autopilot for position #${id}`
          : `Pause autopilot for position #${id}`,
        doneLabel: turningOn
          ? `Autopilot turned on for position #${id}`
          : `Autopilot paused for position #${id}`,
        call: contractCall({
          address: manifest.leashHook,
          abi: leashHookAbi,
          functionName: 'setAutoRebalance',
          args: [position.id, turningOn],
        }),
      },
    ],
  };
}

/** "Save guardrails": `setGuardrails(id, rails)` with the six plain numbers. Owner only. */
export function guardrailsRun(
  manifest: DeploymentManifest,
  id: bigint,
  rails: GuardrailsConfig,
): PositionRun {
  return {
    key: positionActionKey('rails', id),
    successMessage: `New guardrails saved for position #${id.toString()}.`,
    steps: [
      {
        id: 'rails',
        label: `Save guardrails for position #${id.toString()}`,
        doneLabel: `Guardrails saved for position #${id.toString()}`,
        call: contractCall({
          address: manifest.leashHook,
          abi: leashHookAbi,
          functionName: 'setGuardrails',
          args: [
            id,
            {
              minWidth: rails.minWidth,
              maxWidth: rails.maxWidth,
              maxDrift: rails.maxDrift,
              maxMovesPerDay: rails.maxMovesPerDay,
              minDeployedBps: rails.minDeployedBps,
              maxTwapDeviation: rails.maxTwapDeviation,
            },
          ],
        }),
      },
    ],
  };
}

/**
 * "Settle and switch": `migrate(id, strategyAddress)`. Owner only. Returns null when the
 * network has no address for the chosen strategy: nothing is sent then, as before.
 */
export function migrateRun(
  manifest: DeploymentManifest,
  id: bigint,
  target: StrategyKey,
): PositionRun | null {
  const address = manifest.strategies[target];
  if (!isNonZeroAddress(address)) return null;
  const name = STRATEGY_META[target].shortName;
  return {
    key: positionActionKey('migrate', id),
    successMessage: `Position #${id.toString()} now runs ${name}.`,
    steps: [
      {
        id: 'migrate',
        label: `Settle and switch position #${id.toString()} to ${name}`,
        doneLabel: `Position #${id.toString()} switched to ${name}`,
        call: contractCall({
          address: manifest.leashHook,
          abi: leashHookAbi,
          functionName: 'migrate',
          args: [id, address],
        }),
      },
    ],
  };
}

/** "Yes, withdraw": `withdraw(id)`. Owner only. */
export function withdrawRun(manifest: DeploymentManifest, id: bigint): PositionRun {
  return {
    key: positionActionKey('withdraw', id),
    successMessage: `Position #${id.toString()} was withdrawn to your wallet.`,
    steps: [
      {
        id: 'withdraw',
        label: `Withdraw position #${id.toString()}`,
        doneLabel: `Position #${id.toString()} withdrawn`,
        call: contractCall({
          address: manifest.leashHook,
          abi: leashHookAbi,
          functionName: 'withdraw',
          args: [id],
        }),
      },
    ],
  };
}

/** "Claim LETH": `claim(currency)` for one of the pool's two currencies. */
export function claimRun(
  manifest: DeploymentManifest,
  currency: Address,
  symbol: string,
): PositionRun {
  return {
    key: claimActionKey(symbol),
    successMessage: `Your ${symbol} fees were claimed.`,
    steps: [
      {
        id: 'claim',
        label: `Claim ${symbol} fees`,
        doneLabel: `${symbol} fees claimed`,
        call: contractCall({
          address: manifest.leashHook,
          abi: leashHookAbi,
          functionName: 'claim',
          args: [currency],
        }),
      },
    ],
  };
}

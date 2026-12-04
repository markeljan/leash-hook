import type { DeploymentManifest, SupportedChainId } from '../../generated/deployments';
import { getChainById } from '../../lib/chains';
import {
  type ChainOverride,
  chainOverrideEffect,
  sanitizeChainOverride,
} from '../../lib/overrides';

/**
 * Pure logic of Network settings: the ten override fields, what a network card says about
 * itself, and what is in effect. No React and no addresses in here: every value shown comes
 * from the manifest handed in.
 *
 * This screen sends nothing to a contract. Its only writes are the app's network selection
 * and `localStorage['leash.overrides.v1']`, both through `useNetwork()`.
 */

export type OverrideKey = keyof ChainOverride;

export interface OverrideField {
  key: OverrideKey;
  label: string;
  /** The built-in value of the selected network, shown in grey while the field is blank. */
  placeholder: string;
  type: 'url' | 'text';
  /** Spans every column (the 32-byte pool id). */
  wide: boolean;
}

interface OverrideFieldDef {
  key: OverrideKey;
  label: (manifest: DeploymentManifest) => string;
  builtIn: (manifest: DeploymentManifest) => string;
  type?: 'url';
  wide?: boolean;
}

/** The ten fields of the old settings form, in its order, with the redesign's labels. */
const OVERRIDE_FIELD_DEFS: readonly OverrideFieldDef[] = [
  { key: 'rpcUrl', label: () => 'Node address (RPC URL)', builtIn: (m) => m.rpcUrl, type: 'url' },
  { key: 'leashHook', label: () => 'LeashHook', builtIn: (m) => m.leashHook },
  { key: 'backtester', label: () => 'Backtester', builtIn: (m) => m.backtester },
  { key: 'swapRouter', label: () => 'Demo swap router', builtIn: (m) => m.swapRouter },
  {
    key: 'poolId',
    label: () => 'Pool ID (32 bytes)',
    builtIn: (m) => m.demoPool.poolId,
    wide: true,
  },
  {
    key: 'currency0',
    label: (m) => `Token 0 (${m.demoPool.token0Symbol})`,
    builtIn: (m) => m.demoPool.currency0,
  },
  {
    key: 'currency1',
    label: (m) => `Token 1 (${m.demoPool.token1Symbol})`,
    builtIn: (m) => m.demoPool.currency1,
  },
  { key: 'hold', label: () => 'Hold strategy', builtIn: (m) => m.strategies.hold },
  { key: 'trailing', label: () => 'TrailingRange strategy', builtIn: (m) => m.strategies.trailing },
  {
    key: 'volatility',
    label: () => 'VolatilityWidth strategy',
    builtIn: (m) => m.strategies.volatility,
  },
];

export const OVERRIDE_KEYS: readonly OverrideKey[] = OVERRIDE_FIELD_DEFS.map((def) => def.key);

/** The form's fields for one network. `baseManifest` is the manifest WITHOUT the override. */
export function overrideFields(baseManifest: DeploymentManifest): OverrideField[] {
  return OVERRIDE_FIELD_DEFS.map((def) => ({
    key: def.key,
    label: def.label(baseManifest),
    placeholder: def.builtIn(baseManifest),
    type: def.type ?? 'text',
    wide: def.wide === true,
  }));
}

/**
 * What pressing "Save for this browser" does with a valid form: `saved` stores the trimmed,
 * non-blank values; `cleared` means every field is blank, so the network's entry is removed
 * (the old form did the same).
 */
export function saveOutcomeOf(form: ChainOverride): 'saved' | 'cleared' {
  return Object.keys(sanitizeChainOverride(form)).length > 0 ? 'saved' : 'cleared';
}

export interface OverrideEffect {
  /** `overridden` when at least one saved value replaces a built-in one. */
  source: 'built-in' | 'overridden';
  /** Labels of the saved values that are in use, in form order. */
  applied: string[];
  /**
   * Labels of saved values that are not valid and therefore silently lose to the built-in
   * value (an address that is not an address, a pool id that is not 32 bytes). They can only
   * get into storage by hand: the form refuses to save them.
   */
  ignored: string[];
}

/**
 * Which saved values are in effect, named as the form names them. The decision itself is
 * `chainOverrideEffect` in `src/lib/overrides.ts` (the header's network pill uses the same
 * one): a node address is used whenever it is not blank; an address or pool id only when it
 * is valid.
 */
export function describeOverrideEffect(
  activeOverride: ChainOverride | undefined,
  baseManifest: DeploymentManifest,
): OverrideEffect {
  const effect = chainOverrideEffect(activeOverride);
  const labels = new Map(overrideFields(baseManifest).map((field) => [field.key, field.label]));
  const label = (key: OverrideKey) => labels.get(key) ?? key;
  const applied = effect.applied.map(label);
  const ignored = effect.ignored.map(label);
  return { source: applied.length > 0 ? 'overridden' : 'built-in', applied, ignored };
}

/** "A", "A and B", "A, B and C". */
export function joinLabels(labels: readonly string[]): string {
  if (labels.length <= 1) return labels[0] ?? '';
  return `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`;
}

/** The sentences under "In effect now". */
export function effectSentences(effect: OverrideEffect, chainName: string): string[] {
  const sentences: string[] = [];
  if (effect.source === 'built-in') {
    sentences.push(
      effect.ignored.length > 0
        ? `The app is using the built-in deployment for ${chainName}.`
        : `The app is using the built-in deployment for ${chainName}. Nothing is saved for it in this browser.`,
    );
  } else {
    const count = effect.applied.length;
    sentences.push(
      `${count} saved ${count === 1 ? 'value replaces' : 'values replace'} the built-in deployment for ${chainName}: ${joinLabels(effect.applied)}. Everything else is built in.`,
    );
  }
  if (effect.ignored.length > 0) {
    sentences.push(
      `Saved but not valid, so the built-in value is used: ${joinLabels(effect.ignored)}.`,
    );
  }
  return sentences;
}

export interface NetworkCardChip {
  tone: 'ink' | 'positive' | 'warning' | 'negative' | 'neutral';
  label: string;
  /** A dot before the words: lime on the ink chip, the text colour elsewhere. */
  dot?: 'lime' | 'current';
}

export interface NetworkCardStatusInput {
  chainId: SupportedChainId;
  selected: boolean;
  /** The network has contracts, the saved override included. */
  deployed: boolean;
  /** Only meaningful for the selected network: its node did not answer. */
  offline?: boolean;
}

/** What a network without contracts says: mainnet waits for deployment, Anvil for addresses. */
function undeployedChip(chainId: SupportedChainId): NetworkCardChip {
  return chainId === 31337
    ? { tone: 'neutral', label: 'Needs your own addresses' }
    : { tone: 'warning', label: 'Not deployed yet' };
}

/**
 * The status chips of one network card. Drawn on the artboard: "Live · selected",
 * "Not deployed yet", "Needs your own addresses". The other combinations follow the same
 * vocabulary.
 */
export function networkCardChips(input: NetworkCardStatusInput): NetworkCardChip[] {
  const { chainId, selected, deployed, offline = false } = input;
  if (selected && deployed) {
    return offline
      ? [
          { tone: 'ink', label: 'Selected' },
          { tone: 'negative', label: 'Network offline', dot: 'current' },
        ]
      : [{ tone: 'ink', label: 'Live · selected', dot: 'lime' }];
  }
  if (selected) return [{ tone: 'ink', label: 'Selected' }, undeployedChip(chainId)];
  if (deployed) return [{ tone: 'positive', label: 'Live', dot: 'current' }];
  return [undeployedChip(chainId)];
}

/** The name on a network card: the chain's own name ("Unichain", "Unichain Sepolia"). */
export function networkCardTitle(chainId: SupportedChainId): string {
  return getChainById(chainId).name;
}

/** One sentence about a network. `manifest` is that network's manifest. */
export function networkCardDescription(manifest: DeploymentManifest, deployed: boolean): string {
  if (manifest.chainId === 31337) return 'A node on your own machine, for developers.';
  if (manifest.chainId === 1301) {
    return `Testnet with a seeded ${manifest.demoPool.token0Symbol} / ${manifest.demoPool.token1Symbol} demo pool.`;
  }
  return deployed
    ? 'Mainnet.'
    : 'Mainnet. Scripts and fork tests are verified and ready to deploy.';
}

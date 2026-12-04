import { Hourglass } from 'lucide-react';
import type { ReactNode } from 'react';
import { type TxState, transactionStatusText } from '../../data';
import { explorerTxUrl } from '../../lib/format';
import { Chip, cn, STEP_FAILED_TEXT, StepItem, StepList } from '../../ui';

/** The last row while it is still ahead: the design's wording. */
export const TX_FINAL_PENDING_LABEL = 'Confirmed on-chain, about a second';
export const TX_FINAL_DONE_LABEL = 'Confirmed on-chain';

export interface TxProgressRow {
  key: string;
  /** How the row is drawn. 'failed' is the step that did not go through (red cross, "Failed"). */
  state: 'done' | 'active' | 'pending' | 'failed';
  /** Position among the rows shown, from 1. Skipped steps are not rows. */
  n: number;
  text: string;
  /** The second line: "Waiting for you", or "Did not go through" on the failed step. */
  sub: string | null;
  /** The step's transaction, once it was sent. */
  hash: string | null;
}

export interface TxProgressRowOptions {
  /**
   * Add the closing "Confirmed on-chain" row. Default true. A run that stopped (failed or
   * cancelled) never has it, whatever this says: nothing more is coming.
   */
  finalRow?: boolean;
  /** The closing row's wording while it is still ahead. */
  finalLabel?: string;
  /**
   * The sentence for a step while it waits in the wallet, by step id:
   * `{ deposit: 'Confirm the deposit in your wallet' }`. Default: the step's label.
   */
  walletLabels?: Readonly<Record<string, string>>;
}

/**
 * The rows of a run, from the runner's state. Pure, so a screen can also draw them itself.
 * Skipped steps are left out; a step shows its `doneLabel` only once its receipt is in; at
 * most one row is active.
 *
 * Once a run has stopped (`phase: 'error'`: a failure, a revert, a refusal in the wallet, a
 * failed pre-check) the list is what happened and nothing else: the steps that finished and the
 * step that failed. Steps that never started and the closing row are left out, so nothing reads
 * as still waiting. A run that stopped before its first step has no rows.
 */
export function txProgressRows(
  state: TxState,
  { finalRow = true, finalLabel = TX_FINAL_PENDING_LABEL, walletLabels }: TxProgressRowOptions = {},
): TxProgressRow[] {
  if (state.phase === 'idle') return [];
  const running = state.phase === 'running';
  const stopped = state.phase === 'error';
  const rows: TxProgressRow[] = [];

  state.steps.forEach((step, index) => {
    if (step.status === 'skipped') return;
    const base = { key: step.id, n: rows.length + 1, hash: step.hash };
    switch (step.status) {
      case 'done':
        rows.push({ ...base, state: 'done', text: step.doneLabel, sub: null });
        break;
      case 'wallet':
        rows.push({
          ...base,
          state: 'active',
          text: walletLabels?.[step.id] ?? step.label,
          sub: 'Waiting for you',
        });
        break;
      case 'confirming':
        rows.push({
          ...base,
          state: 'active',
          text: step.label,
          sub: 'Sent, waiting for the network',
        });
        break;
      case 'failed':
        rows.push({ ...base, state: 'failed', text: step.label, sub: STEP_FAILED_TEXT });
        break;
      default:
        // Pending. A run that stopped never reached this step: it is not listed.
        if (stopped) break;
        // The runner is on this step when it is deciding whether the step is needed.
        if (running && index === state.activeIndex) {
          rows.push({ ...base, state: 'active', text: step.label, sub: 'Getting ready' });
        } else {
          rows.push({ ...base, state: 'pending', text: step.label, sub: null });
        }
    }
  });

  if (finalRow && !stopped) {
    const base = { key: 'confirmed-on-chain', n: rows.length + 1, hash: null };
    if (state.phase === 'success') {
      rows.push({ ...base, state: 'done', text: TX_FINAL_DONE_LABEL, sub: null });
    } else if (running && state.stage === 'refreshing') {
      rows.push({
        ...base,
        state: 'active',
        text: TX_FINAL_DONE_LABEL,
        sub: 'Updating the figures',
      });
    } else {
      rows.push({ ...base, state: 'pending', text: finalLabel, sub: null });
    }
  }
  return rows;
}

/**
 * What the button that started a run says while it is busy: "Waiting for wallet" while the
 * wallet has to answer, then the network, then the refresh. Null when nothing is running.
 */
export function txBusyLabel(state: TxState): string | null {
  if (state.phase !== 'running') return null;
  switch (state.stage) {
    case 'switching':
    case 'wallet':
      return 'Waiting for wallet';
    case 'confirming':
      return 'Waiting for the network';
    case 'refreshing':
      return 'Updating the figures';
    default:
      return 'Getting ready';
  }
}

export interface TxProgressProps extends TxProgressRowOptions {
  /** `useTransaction(channel).state`. */
  state: TxState;
  /** `manifest.explorerUrl`: a sent step then links to its transaction. No link without it. */
  explorerUrl?: string;
  /** Accessible name of the list. Default "Transaction progress". */
  label?: string;
  /**
   * Announce where the run is through a polite live region. Default true; pass false when the
   * screen already renders `transactionStatusText(state)` itself.
   */
  announce?: boolean;
  className?: string;
}

/**
 * "Transaction in progress": the runner's steps as a list. Renders nothing while idle, and
 * nothing for a run that stopped before any step started (a failed pre-check). After a failure
 * or a cancel it keeps the finished steps and the failed one. The failure itself belongs in
 * `TxError` and the outcome in `TxSuccess`, next to the action.
 */
export function TxProgress({
  state,
  explorerUrl,
  label = 'Transaction progress',
  announce = true,
  finalRow,
  finalLabel,
  walletLabels,
  className,
}: TxProgressProps) {
  if (state.phase === 'idle') return null;
  const rows = txProgressRows(state, { finalRow, finalLabel, walletLabels });
  const running = state.phase === 'running';
  // Stopped before the first step: there is nothing to list, and `TxError` says why.
  if (rows.length === 0 && !running) return null;
  // Before the first step and while the wallet switches network no row says what is going on.
  const noActiveRow = running && !rows.some((row) => row.state === 'active');

  return (
    <div className={cn('flex flex-col gap-3.5', className)}>
      <StepList label={label}>
        {rows.map((row) => {
          const link =
            row.state === 'done' ? null : explorerTxUrl(explorerUrl, row.hash ?? undefined);
          let sub: ReactNode = row.sub;
          if (link) {
            sub = (
              <>
                {row.sub}
                {row.sub ? ' · ' : null}
                <a
                  href={link}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`View transaction: ${row.text} (opens in a new tab)`}
                >
                  View transaction
                </a>
              </>
            );
          }
          return (
            // Every state used here has a 28px badge, so the rows line up. A failed row gets its
            // words from `row.sub` (the primitive's own default line is not used twice).
            <StepItem key={row.key} state={row.state} n={row.n} sub={sub}>
              {row.text}
            </StepItem>
          );
        })}
      </StepList>
      {announce ? (
        <p role="status" className={noActiveRow ? 'text-ink-2 text-sm' : 'sr-only'}>
          {running ? transactionStatusText(state) : null}
        </p>
      ) : null}
    </div>
  );
}

export interface ClosedBlockWaitProps {
  /** Add the line that names the way out. Default false. */
  detail?: boolean;
  className?: string;
}

/**
 * "Waiting for a closed block": strategies read the last closed block, and the pool has none
 * to read yet. The old app showed this on a position whose preview could not run
 * (`previewKindOf(position) === 'waiting'`). It is a standing state, not a step of a run.
 */
export function ClosedBlockWait({ detail = false, className }: ClosedBlockWaitProps) {
  return (
    <span className={cn('inline-flex flex-col items-start gap-1', className)}>
      <Chip tone="neutral" icon={<Hourglass size={14} strokeWidth={2.2} aria-hidden="true" />}>
        Waiting for a closed block
      </Chip>
      {detail ? (
        <span className="text-caption text-ink-3">
          No closed block to read yet. Swap once more, then try again.
        </span>
      ) : null}
    </span>
  );
}

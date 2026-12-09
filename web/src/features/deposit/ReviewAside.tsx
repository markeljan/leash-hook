import { Link } from '@tanstack/react-router';
import { Lock } from 'lucide-react';
import {
  successLinkClass,
  TxError,
  TxProgress,
  TxSuccess,
  txBusyLabel,
  WalletReadinessNotice,
} from '../../app/states';
import {
  isNativeToken0,
  type TransactionHandle,
  useCompare,
  useStrategyFee,
  useTelemetry,
  useTokenBalances,
  useTokenPrices,
} from '../../data';
import { useNetwork } from '../../hooks/useNetwork';
import { displayTokenAmount } from '../../lib/display';
import { STRATEGY_META } from '../../lib/strategies';
import { formatUsd } from '../../lib/usd';
import { Button, Card, KeyValue, KeyValueList, Notice, StepItem, StepList } from '../../ui';
import { useWallet } from '../../wallet';
import { depositWalletLabels } from './depositSteps';
import type { DepositDraft } from './draft';
import {
  approvalHint,
  depositUsd,
  feeCopy,
  type ParsedAmounts,
  reviewRange,
  successCopy,
  walletAsks,
} from './model';
import { RailsIcons, RangeMini } from './viz/ReviewSummary';

/** What the form's own checks said on the last press of the button. */
export interface FormProblem {
  message: string;
  /** The contract term of the broken rule, or null. */
  term: string | null;
}

export interface ReviewAsideProps {
  draft: DepositDraft;
  parsed: ParsedAmounts;
  tx: TransactionHandle;
  problem: FormProblem | null;
  onSubmit: () => void;
  onDismissProblem: () => void;
}

/** The summary of the form, what the wallet will ask for, and the one main action. */
export function ReviewAside({
  draft,
  parsed,
  tx,
  problem,
  onSubmit,
  onDismissProblem,
}: ReviewAsideProps) {
  const wallet = useWallet();
  const { manifest, isReady } = useNetwork();
  const compare = useCompare();
  const balances = useTokenBalances();
  const telemetry = useTelemetry();
  const prices = useTokenPrices();
  const { form } = draft;
  const { state } = tx;
  const { token0Symbol, token1Symbol } = manifest.demoPool;

  const strategyName = STRATEGY_META[form.strategyKey].shortName;
  const range = reviewRange(form.tickLower, form.tickUpper);
  const usd = depositUsd(form, token0Symbol, token1Symbol, prices);
  const total = parsed.amount0 === undefined ? null : usd.total;

  const strategy = manifest.strategies[form.strategyKey];
  const strategyAddress = strategy.toLowerCase();
  const compared =
    compare.view === 'rows'
      ? compare.rows?.find((row) => row.strategy.toLowerCase() === strategyAddress)
      : undefined;
  // The fee is fixed when a strategy is registered, so both sources agree. The comparison is
  // often already on screen; the strategy's own read answers when it has no rows.
  const strategyFee = useStrategyFee(strategy);
  const fee = feeCopy(compared?.perfFeeBps ?? strategyFee.perfFeeBps);

  const amountText = (value: bigint) => displayTokenAmount(value, { fixed: false });
  const depositText =
    parsed.amount0 === undefined
      ? '—'
      : `${amountText(parsed.amount0)} ${token0Symbol} + ${amountText(parsed.amount1)} ${token1Symbol}`;

  const asks = walletAsks(
    approvalHint(isNativeToken0(manifest), parsed, balances.data),
    token0Symbol,
    token1Symbol,
  );
  // While a run is going, and where it stopped when it failed, the live steps replace the list.
  const showProgress =
    state.phase === 'running' || (state.phase === 'error' && state.steps.length > 0);

  const opened = draft.submitted
    ? successCopy(
        STRATEGY_META[draft.submitted.strategyKey].shortName,
        draft.submitted.autoRebalance,
      )
    : null;

  return (
    <Card as="aside" variant="selected" aria-label="Review" className="flex flex-col gap-5">
      <h2 className="font-display text-title">Review</h2>

      <div className="flex flex-col gap-0.5" data-review-total="">
        <span className="text-caption text-ink-3">Deposit, up to</span>
        {total === null ? null : (
          <span className="font-display text-figure tabular-nums">{formatUsd(total)}</span>
        )}
        <span className={total === null ? 'font-semibold' : 'text-ink-2 text-sm tabular-nums'}>
          {depositText}
        </span>
      </div>

      <KeyValueList closed>
        <KeyValue label="Strategy">{strategyName}</KeyValue>
        <KeyValue label="Starting range" sub={range.prices}>
          <span className="ml-auto flex w-36 flex-col items-end gap-1.5">
            <RangeMini
              tickLower={form.tickLower}
              tickUpper={form.tickUpper}
              price={telemetry.data?.latestTick ?? null}
            />
            {range.ticks}
          </span>
        </KeyValue>
        <KeyValue label="Guardrails" weight="medium">
          <RailsIcons rails={form.rails} tickLower={form.tickLower} tickUpper={form.tickUpper} />
        </KeyValue>
        <KeyValue label="Autopilot">{form.autoRebalance ? 'On' : 'Off'}</KeyValue>
        <KeyValue label="Strategy fee" sub={fee.sub}>
          {fee.value}
        </KeyValue>
      </KeyValueList>

      {showProgress ? (
        <TxProgress
          state={state}
          explorerUrl={manifest.explorerUrl}
          walletLabels={depositWalletLabels(manifest)}
        />
      ) : (
        <div className="relative flex flex-col gap-2.5">
          <span className="font-semibold">Your wallet will ask you to</span>
          <StepList gap={8} label="Your wallet will ask you to">
            {asks.map((ask) => (
              <StepItem key={ask.key} state={ask.state} n={ask.n} size={24}>
                {ask.text}
              </StepItem>
            ))}
          </StepList>
          {/* The rows say "if needed" until the allowances are read; say so to assistive tech. */}
          {balances.isLoading ? (
            <span role="status" className="sr-only">
              Checking token allowances…
            </span>
          ) : null}
        </div>
      )}

      {/* Nothing, "No wallet connected", or "Wallet on the wrong network". */}
      <WalletReadinessNotice>
        Fill in every step first; a wallet is only needed to send.
      </WalletReadinessNotice>

      {/* Enabled with no wallet and on a wrong chain: the runner answers both. */}
      <Button
        variant="main"
        fullWidth
        busy={tx.isRunning}
        busyLabel={txBusyLabel(state)}
        disabled={!isReady || wallet.status === 'loading' || wallet.status === 'unavailable'}
        onClick={onSubmit}
      >
        Deposit with {strategyName}
      </Button>
      <p className="flex items-center gap-1.5 text-caption text-ink-3">
        <Lock size={12} strokeWidth={2.2} aria-hidden="true" />
        Only you can change or withdraw it, any time.
      </p>

      {problem ? (
        <Notice
          tone="error"
          title="The deposit was not sent."
          code={problem.term ?? undefined}
          codePlacement="below"
          onDismiss={onDismissProblem}
        >
          {problem.message}
        </Notice>
      ) : null}

      <TxError
        error={state.error}
        onDismiss={tx.reset}
        retry={
          <Button variant="plain" size="sm" onClick={onSubmit}>
            Try again
          </Button>
        }
      />

      {state.phase === 'success' ? (
        <TxSuccess
          tone="strong"
          title={opened?.title ?? state.successMessage ?? 'Position opened.'}
          hash={state.hash ?? undefined}
          explorerUrl={manifest.explorerUrl}
          onDismiss={tx.reset}
          action={
            <Link to="/positions" className={successLinkClass}>
              View position
            </Link>
          }
        >
          {opened?.detail}
        </TxSuccess>
      ) : null}
    </Card>
  );
}

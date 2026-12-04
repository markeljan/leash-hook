import { Link } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';
import { useId } from 'react';
import { EmptyView, ErrorNotice, NetworkUnreachable, NotDeployed } from '../../app/states';
import type { CompareView, ScoredCompareRow } from '../../data';
import { useNetwork } from '../../hooks/useNetwork';
import { describeError } from '../../lib/errors';
import { formatBpsPercent } from '../../lib/format';
import type { ValidationErrors } from '../../lib/guardrails';
import { handOffToDeposit } from '../../state';
import {
  Button,
  buttonClass,
  Card,
  CardHeader,
  cn,
  DataTable,
  type DataTableColumn,
  type DataTableRow,
  LoadingState,
  Mono,
  Notice,
  Skeleton,
  toast,
} from '../../ui';
import {
  bracketRange,
  differenceText,
  directionOf,
  replayProblemOf,
  resultHeadline,
  strategyCopy,
  validationLines,
  valueText,
} from './compareView';
import { StrategyCard } from './StrategyCard';

/** How long the hand-off confirmation stays, as the old "Copied to Deposit" label did. */
const HANDOFF_NOTICE_MS = 2200;
const HANDOFF_TOAST_ID = 'compare-handoff';

/**
 * "Use these settings": the rules and the starting range of the sandbox (not the history
 * window) go to Open a position; the link then takes you there. Nothing is sent on-chain.
 */
function copySettingsToDeposit() {
  handOffToDeposit();
  toast.info('Your rules and starting range were copied to Open a position.', {
    id: HANDOFF_TOAST_ID,
    duration: HANDOFF_NOTICE_MS,
  });
}

export interface ResultsProps {
  /** Which of the six states the results are in (`useCompare().view`). */
  view: CompareView;
  /** The scored rows in contract order: hold, trailing, volatility. Never sorted. */
  rows: readonly ScoredCompareRow[] | undefined;
  /** True while the rows on screen belong to the previous rules and the new replay is loading. */
  isStale: boolean;
  /** Field messages of the live sandbox, for the invalid state. */
  validation: ValidationErrors;
  /** What the replay threw, for the error state. */
  error: unknown;
  /** Runs the replay again. */
  onRetry: () => unknown;
  /** How many strategies are compared: the number of cards drawn while loading. */
  candidateCount: number;
}

/** The right-hand column: the result banner, the strategy cards, the table and the note. */
export function Results({
  view,
  rows,
  isStale,
  validation,
  error,
  onRetry,
  candidateCount,
}: ResultsProps) {
  if (view === 'not-ready') return <NotDeployed />;
  if (view === 'invalid') return <InvalidRules validation={validation} />;
  if (view === 'error') {
    return (
      <WithHandOff>
        <ReplayFailed error={error} onRetry={onRetry} />
      </WithHandOff>
    );
  }
  if (view === 'loading') {
    return (
      <WithHandOff>
        <ReplayLoading count={candidateCount} />
      </WithHandOff>
    );
  }
  if (view === 'rows' && rows !== undefined && rows.length > 0) {
    return <ReplayResults rows={rows} isStale={isStale} />;
  }
  return <NothingToCompare />;
}

/* ------------------------------------------------------------------- states */

/**
 * The rules are valid but there is no result on screen (still loading, too little history on a
 * fresh pool, a failed read). The old app let you copy a valid sandbox to the deposit form in
 * every one of those cases, so the hand-off stays available under the state.
 */
function WithHandOff({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-5">
      {children}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <span className="text-ink-2 text-sm">
          You can open a position with these rules without a replay.
        </span>
        <Link
          to="/deposit"
          onClick={copySettingsToDeposit}
          className={buttonClass({ variant: 'plain' })}
        >
          Use these settings
          <ArrowRight size={18} strokeWidth={2.2} aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}

/** The live sandbox breaks a rule: nothing can be replayed until it is fixed. */
function InvalidRules({ validation }: { validation: ValidationErrors }) {
  const lines = validationLines(validation);
  return (
    <Notice
      tone="warning"
      title={
        <>
          Adjust the starting range or guardrails in Your rules to satisfy{' '}
          <Mono>GuardrailsLib</Mono> constraints.
        </>
      }
    >
      {lines.length > 0 ? (
        <ul className="mt-1.5 flex list-none flex-col gap-1 p-0">
          {lines.map((line) => (
            <li key={line.key}>
              {line.term === null ? null : (
                <>
                  <Mono size={13}>{line.term}</Mono>
                  {' · '}
                </>
              )}
              {line.message}
            </li>
          ))}
        </ul>
      ) : null}
    </Notice>
  );
}

/** Cards in the shape of what is coming, one per strategy compared (three when not known). */
function ReplayLoading({ count }: { count: number }) {
  const cards = Array.from({ length: count > 0 ? count : 3 }, (_, index) => index);
  return (
    <LoadingState label="Reading prices from the chain…">
      <div className="grid-fit-[250px] gap-4">
        {cards.map((index) => (
          <Card key={index} as="div" padding={20} className="flex flex-col gap-4">
            <Skeleton width={45} />
            <Skeleton width={80} />
            <Skeleton shape="tile" />
            <Skeleton shape="panel" />
          </Card>
        ))}
      </div>
    </LoadingState>
  );
}

/** The replay did not come back: too little history, a silent node, or a contract answer. */
function ReplayFailed({ error, onRetry }: { error: unknown; onRetry: () => unknown }) {
  const { isTestnet } = useNetwork();
  const problem = replayProblemOf(error);
  const retry = (
    <Button variant="plain" size="sm" onClick={() => void onRetry()}>
      Try again
    </Button>
  );

  if (problem === 'unreachable') {
    return (
      <Card>
        <NetworkUnreachable />
      </Card>
    );
  }

  if (problem === 'history') {
    const plain = describeError(error);
    return (
      <Card className="flex flex-col items-center gap-3.5">
        <EmptyView
          art="positions"
          title={plain.title.replace(/\.$/, '')}
          actions={
            <>
              {isTestnet ? (
                <Link to="/testnet" className={buttonClass({ variant: 'strong' })}>
                  Testnet tools
                </Link>
              ) : null}
              <Button variant="plain" onClick={() => void onRetry()}>
                Try again
              </Button>
            </>
          }
        >
          {plain.detail}
        </EmptyView>
        {plain.code ? (
          <Mono size={12} className="text-ink-3">
            {plain.code}
          </Mono>
        ) : null}
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <ErrorNotice error={error} retry={retry} />
      <p className="text-ink-3 text-micro">
        The replay (<Mono>Backtester.compare</Mono>) reverted or failed.
      </p>
    </div>
  );
}

/** This network has contracts, but no Backtester or no strategy to replay. */
function NothingToCompare() {
  return (
    <Card>
      <EmptyView
        art="offline"
        title="Nothing to compare on this network"
        actions={
          <Link to="/settings" className={buttonClass({ variant: 'plain' })}>
            Network settings
          </Link>
        }
      >
        No replay contract or strategy address is set here. Add them in Network settings.
      </EmptyView>
    </Card>
  );
}

/* ------------------------------------------------------------------ results */

function ReplayResults({ rows, isStale }: { rows: readonly ScoredCompareRow[]; isStale: boolean }) {
  const { manifest, strategyLookup } = useNetwork();
  const id = useId();
  const bannerId = `${id}-banner`;
  const tableId = `${id}-table`;
  const token1 = manifest.demoPool.token1Symbol;
  const result = resultHeadline(rows, strategyLookup);
  const steps = rows[0]?.replay.steps ?? 0;

  const columns: DataTableColumn[] = [
    { key: 'strategy', header: 'Strategy' },
    { key: 'value', header: `Value (${token1})` },
    { key: 'bench', header: `Did nothing (${token1})` },
    { key: 'difference', header: 'Difference' },
    { key: 'moves', header: 'Moves / blocked' },
    { key: 'range', header: 'Final range' },
    { key: 'fee', header: 'Fee' },
    { key: 'record', header: 'Live W / T / L' },
  ];

  const tableRows: DataTableRow[] = rows.map((row) => {
    const direction = directionOf(row.delta.sign);
    return {
      key: row.strategy,
      cells: [
        strategyCopy(row.strategy, strategyLookup).title,
        valueText(row.replay.strategyValue),
        valueText(row.replay.benchmarkValue),
        <span
          key="difference"
          className={cn(
            'font-semibold',
            direction === 'up'
              ? 'text-positive'
              : direction === 'down'
                ? 'text-negative'
                : 'text-ink-2',
          )}
        >
          {differenceText(row.delta)}
        </span>,
        `${row.replay.moves} / ${row.replay.rejected}`,
        bracketRange(row.replay.finalLower, row.replay.finalUpper),
        formatBpsPercent(row.perfFeeBps),
        `${row.liveWins} / ${row.liveTies} / ${row.liveLosses}`,
      ],
    };
  });

  return (
    <div className="flex flex-col gap-5" aria-busy={isStale || undefined}>
      <Card
        variant="lime"
        className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4"
        aria-labelledby={bannerId}
      >
        <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-1">
          <span className="font-semibold text-sm leading-5.5">Result of your replay</span>
          <h2 id={bannerId} className="text-balance font-display text-figure">
            {result.headline}
          </h2>
          <span className="text-sm">{result.sub}</span>
        </div>
        <Link
          to="/deposit"
          onClick={copySettingsToDeposit}
          className={buttonClass({ variant: 'strong', size: 'lg' })}
        >
          Use these settings
          <ArrowRight size={18} strokeWidth={2.2} aria-hidden="true" />
        </Link>
      </Card>

      {/* While the next replay loads the previous figures stay, dimmed; a hidden line says so. */}
      <p role="status" className="sr-only">
        {isStale ? 'Updating the replay for your new rules…' : ''}
      </p>

      <div
        className={cn(
          'flex flex-col gap-5 transition-opacity motion-reduce:transition-none',
          isStale && 'opacity-60',
        )}
      >
        <div className="grid-fit-[250px] gap-4">
          {rows.map((row) => (
            <StrategyCard key={row.strategy} row={row} />
          ))}
        </div>

        <Card className="flex flex-col gap-3.5" aria-labelledby={tableId}>
          <CardHeader id={tableId} size="sm" title="Side by side" />
          <DataTable
            caption={`Each strategy replayed across ${steps} price steps, before its fee, with values in ${token1}`}
            minWidth="wide"
            columns={columns}
            rows={tableRows}
          />
        </Card>
      </div>

      <Notice tone="note" announce="off">
        “Did nothing” is your starting range left untouched. Values are in {token1} at the latest
        recorded price, before the strategy's fee. The replay runs on-chain with the same no-swap,
        average-price and move-limit rules the live hook enforces, so what you see here is what a
        real position would have been allowed to do. Past results do not predict future ones.
      </Notice>
    </div>
  );
}

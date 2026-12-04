import { Link } from '@tanstack/react-router';
import { EmptyView } from '../../app/states';
import { useCompare, useTelemetry, useTokenBalances } from '../../data';
import { useNetwork } from '../../hooks/useNetwork';
import { displayTick, displayTokenAmount, typographicMinus } from '../../lib/display';
import {
  GUARDRAIL_PRESETS,
  type GuardrailPreset,
  type GuardrailsConfig,
  MAX_INT24,
  MAX_UINT16,
  maxUsableTick,
  minUsableTick,
  type ValidationErrors,
} from '../../lib/guardrails';
import {
  STRATEGY_META,
  STRATEGY_ONE_LINERS,
  STRATEGY_ORDER,
  type StrategyKey,
} from '../../lib/strategies';
import {
  Card,
  CardHeader,
  Chip,
  ChoiceCard,
  ChoiceGroup,
  Field,
  LoadingState,
  Notice,
  RangeTrack,
  SegmentedPills,
  Skeleton,
  StepBadge,
  Switch,
} from '../../ui';
import {
  applyPreset,
  setAmount,
  setAutoRebalance,
  setBothAmounts,
  setRail,
  setStrategy,
  setTick,
} from './draft';
import {
  bpsToPercentText,
  type DepositFormState,
  describeRange,
  type ParsedAmounts,
  PRESET_COPY,
  percentTextToBps,
  QUICK_AMOUNTS,
  selectedQuickAmount,
  shortTokens,
  spacingOf,
  tickPriceHelper,
  widthSentence,
} from './model';
import { NumberField } from './NumberField';

/** The text link in a step header: 14px, weight 600, with a 44px target that adds no height. */
const HEADER_LINK = '-my-1.5 inline-flex min-h-11 items-center font-semibold text-sm';

const STEP_CARD = 'flex flex-col gap-4';

/**
 * A pair of fields shares one message, printed once under the first field (its `error`). The
 * second field is marked `invalid` and described by that same message: `Field` prints the helper
 * or error of an input under the id "<input id>-note".
 */
function sharedError(firstFieldId: string, message: string | undefined) {
  return {
    invalid: Boolean(message),
    'aria-describedby': message ? `${firstFieldId}-note` : undefined,
  };
}

// ---------------------------------------------------------------------------------------------
// 1. Strategy
// ---------------------------------------------------------------------------------------------

export function StrategyStep({ strategyKey }: { strategyKey: StrategyKey }) {
  const { manifest } = useNetwork();
  const compare = useCompare();
  const rows = compare.view === 'rows' ? (compare.rows ?? []) : [];

  return (
    <Card className={STEP_CARD} aria-labelledby="deposit-strategy">
      <CardHeader id="deposit-strategy" lead={<StepBadge n={1} />} title="Pick a strategy" />
      <ChoiceGroup
        labelledBy="deposit-strategy"
        value={strategyKey}
        onChange={setStrategy}
        className="grid-fit-[220px] gap-3"
      >
        {STRATEGY_ORDER.map((key) => {
          const address = manifest.strategies[key].toLowerCase();
          const row = rows.find((candidate) => candidate.strategy.toLowerCase() === address);
          return (
            <ChoiceCard
              key={key}
              value={key}
              title={STRATEGY_META[key].shortName}
              description={STRATEGY_ONE_LINERS[key]}
              footer={
                row ? (
                  <Chip tone={key === strategyKey ? 'ink' : 'neutral'} size="sm">
                    {typographicMinus(row.delta.pctText)} in your replay
                  </Chip>
                ) : undefined
              }
            />
          );
        })}
      </ChoiceGroup>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// 2. Starting range
// ---------------------------------------------------------------------------------------------

export interface RangeStepProps {
  form: DepositFormState;
  fromCompare: boolean;
  /** The range message, already gated by `touched`. */
  error: string | undefined;
  onBlur: () => void;
}

export function RangeStep({ form, fromCompare, error, onBlur }: RangeStepProps) {
  const { manifest } = useNetwork();
  const telemetry = useTelemetry();
  const spacing = spacingOf(manifest);
  const { token0Symbol, token1Symbol } = manifest.demoPool;
  const { tickLower, tickUpper } = form;
  const price = telemetry.data?.latestTick ?? null;

  return (
    <Card className={STEP_CARD} aria-labelledby="deposit-range">
      <CardHeader
        id="deposit-range"
        lead={<StepBadge n={2} />}
        title="Choose your starting range"
        aside={fromCompare ? <Chip tone="info">Copied from your comparison</Chip> : undefined}
      />
      <div className="grid-fit-[200px] gap-3">
        <NumberField
          id="deposit-tick-lower"
          name="tickLower"
          label="Lower tick"
          min={minUsableTick(spacing)}
          max={maxUsableTick(spacing)}
          step={spacing}
          value={tickLower}
          onValue={(tick) => setTick('lower', tick)}
          onBlur={onBlur}
          helper={tickPriceHelper(tickLower, token0Symbol, token1Symbol)}
          helperSize="caption"
          error={error}
        />
        <NumberField
          id="deposit-tick-upper"
          name="tickUpper"
          label="Upper tick"
          min={minUsableTick(spacing)}
          max={maxUsableTick(spacing)}
          step={spacing}
          value={tickUpper}
          onValue={(tick) => setTick('upper', tick)}
          onBlur={onBlur}
          helper={tickPriceHelper(tickUpper, token0Symbol, token1Symbol)}
          helperSize="caption"
          {...sharedError('deposit-tick-lower', error)}
        />
      </div>

      {telemetry.data === undefined && !telemetry.isError ? (
        // The first read is on its way: a block of the track's height, so nothing jumps.
        <LoadingState label="Reading prices from the chain…" labelHidden>
          <Skeleton shape="panel" className="h-16" />
        </LoadingState>
      ) : (
        <RangeTrack
          // The artboard's 64px box: marker at 6px, rail at 20px, labels at 46px.
          inset
          describe={describeRange(tickLower, tickUpper, price)}
          range={{ lower: tickLower, upper: tickUpper }}
          price={price}
          priceLabel={price === null ? undefined : `Price now ${displayTick(price)}`}
          labels={[
            {
              text: displayTick(Math.min(tickLower, tickUpper)),
              at: Math.min(tickLower, tickUpper),
              tone: 'body',
            },
            {
              text: displayTick(Math.max(tickLower, tickUpper)),
              at: Math.max(tickLower, tickUpper),
              align: 'end',
              tone: 'body',
            },
          ]}
        />
      )}

      {telemetry.data !== undefined && price === null ? (
        <EmptyView title="No price recorded yet" level={3}>
          Nobody has swapped in this pool so far. Your range opens where you set it, and the first
          swap sets the price.
        </EmptyView>
      ) : null}

      <p className="text-pretty text-ink-3 text-sm">
        {widthSentence(tickLower, tickUpper, spacing)} A tiny benchmark marker stays at this range
        for the life of the position, so "doing nothing" can always be measured exactly.
      </p>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// 3. Amounts
// ---------------------------------------------------------------------------------------------

export interface AmountsStepProps {
  form: DepositFormState;
  parsed: ParsedAmounts;
  /** The amount message, already gated by `touched`. */
  error: string | undefined;
  onBlur: () => void;
  /** Typing an amount clears the last failure, as before. */
  onEdit: () => void;
}

export function AmountsStep({ form, parsed, error, onBlur, onEdit }: AmountsStepProps) {
  const { manifest, isTestnet } = useNetwork();
  const balances = useTokenBalances();
  const { token0Symbol, token1Symbol } = manifest.demoPool;
  const short = shortTokens(parsed, balances.data, token0Symbol, token1Symbol);

  const balanceText = (value: bigint | undefined) =>
    `Balance ${value === undefined ? '—' : displayTokenAmount(value, { digits: 2 })}`;

  return (
    <Card className={STEP_CARD} aria-labelledby="deposit-amounts">
      <CardHeader
        id="deposit-amounts"
        lead={<StepBadge n={3} />}
        title="Say how much to deposit"
        aside={
          isTestnet ? (
            <Link to="/testnet" className={HEADER_LINK}>
              Need demo tokens? Mint 1,000 of each
            </Link>
          ) : undefined
        }
      />
      <div className="grid-fit-[200px] gap-3">
        <Field
          id="deposit-amount0"
          name="amount0"
          size="amount"
          label={`${token0Symbol}, up to`}
          labelAside={balanceText(balances.data?.bal0)}
          unit={token0Symbol}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={form.amount0}
          onChange={(event) => {
            setAmount(0, event.target.value);
            onEdit();
          }}
          onBlur={onBlur}
          error={error}
        />
        <Field
          id="deposit-amount1"
          name="amount1"
          size="amount"
          label={`${token1Symbol}, up to`}
          labelAside={balanceText(balances.data?.bal1)}
          unit={token1Symbol}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={form.amount1}
          onChange={(event) => {
            setAmount(1, event.target.value);
            onEdit();
          }}
          onBlur={onBlur}
          {...sharedError('deposit-amount0', error)}
        />
      </div>
      <SegmentedPills
        shape="box"
        label="Set both to"
        options={QUICK_AMOUNTS.map((amount) => ({ value: amount, label: String(amount) }))}
        value={selectedQuickAmount(parsed)}
        onChange={(amount) => {
          setBothAmounts(String(amount));
          onEdit();
        }}
      />
      {short.length > 0 ? (
        <Notice
          tone="warning"
          title={`Your wallet holds less ${short.join(' and ')} than this.`}
          actions={
            isTestnet ? (
              <Link to="/testnet" className={HEADER_LINK}>
                Get demo tokens
              </Link>
            ) : undefined
          }
        >
          The deposit takes the full amount, so it would not go through.
        </Notice>
      ) : null}
      <p className="text-pretty text-ink-3 text-sm">
        These are maximums. Whatever does not fit the range at the current price stays idle inside
        your position and comes back when you withdraw.
      </p>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// 4. Guardrails
// ---------------------------------------------------------------------------------------------

interface RuleField {
  key: keyof GuardrailsConfig;
  label: string;
  unit: string;
  prefix?: string;
  helper?: string;
  /** In ticks or counts; `spacing` means the pool's tick spacing. */
  step: number | 'spacing';
  min: number | 'spacing';
  max: number;
}

/** The six rules in contract order: plain label first, the contract term in mono underneath. */
const RULE_FIELDS: readonly RuleField[] = [
  {
    key: 'minWidth',
    label: 'Narrowest range',
    unit: 'ticks',
    step: 'spacing',
    min: 'spacing',
    max: MAX_INT24,
  },
  {
    key: 'maxWidth',
    label: 'Widest range',
    unit: 'ticks',
    step: 'spacing',
    min: 'spacing',
    max: MAX_INT24,
  },
  {
    key: 'maxDrift',
    label: 'Biggest shift per move',
    unit: 'ticks',
    step: 'spacing',
    min: 0,
    max: MAX_INT24,
  },
  {
    key: 'maxMovesPerDay',
    label: 'Moves per day',
    unit: 'per UTC day',
    helper: '0 pauses all moves',
    step: 1,
    min: 0,
    max: MAX_UINT16,
  },
  // Edited as a percentage, stored and sent as basis points (shown in the helper).
  {
    key: 'minDeployedBps',
    label: 'Keep at least this much working',
    unit: '%',
    step: 1,
    min: 0,
    max: 100,
  },
  {
    key: 'maxTwapDeviation',
    label: 'Stay near the average price',
    unit: 'ticks',
    prefix: '±',
    helper: '0 turns it off',
    step: 20,
    min: 0,
    max: MAX_INT24,
  },
];

function isPresetApplied(form: DepositFormState, preset: GuardrailPreset): boolean {
  return (
    form.tickLower === preset.tickLower &&
    form.tickUpper === preset.tickUpper &&
    RULE_FIELDS.every((field) => form.rails[field.key] === preset.rails[field.key])
  );
}

export interface GuardrailsStepProps {
  form: DepositFormState;
  /** Field messages, already gated by `touched`. */
  errors: ValidationErrors;
  onBlur: () => void;
}

export function GuardrailsStep({ form, errors, onBlur }: GuardrailsStepProps) {
  const { manifest } = useNetwork();
  const spacing = spacingOf(manifest);
  const { rails } = form;

  return (
    <Card className={STEP_CARD} aria-labelledby="deposit-rules">
      <CardHeader
        id="deposit-rules"
        lead={<StepBadge n={4} />}
        title="Set your guardrails"
        aside={
          <Link to="/compare" className={HEADER_LINK}>
            Test them in Compare first
          </Link>
        }
      />
      <p className="text-ink-3 text-sm">
        The hook checks every move against these on-chain. A move that breaks one simply does not
        happen.
      </p>
      <div className="grid-fit-[220px] gap-x-3 gap-y-4">
        {RULE_FIELDS.map((field) => {
          const percent = field.key === 'minDeployedBps';
          return (
            <NumberField
              key={field.key}
              id={`deposit-rule-${field.key}`}
              name={field.key}
              label={field.label}
              unit={field.unit}
              prefix={field.prefix}
              term={field.key}
              helper={percent ? String(rails.minDeployedBps) : field.helper}
              step={field.step === 'spacing' ? spacing : field.step}
              min={field.min === 'spacing' ? spacing : field.min}
              max={field.max}
              value={rails[field.key]}
              onValue={(value) => setRail(field.key, value)}
              toNumber={percent ? percentTextToBps : undefined}
              toText={percent ? bpsToPercentText : undefined}
              onBlur={onBlur}
              error={errors[field.key]}
            />
          );
        })}
      </div>
      <div className="flex flex-col gap-2.5">
        <span id="deposit-presets" className="font-semibold">
          Or start from a preset
        </span>
        {/* biome-ignore lint/a11y/useSemanticElements: a fieldset would need a legend; the label above names the group */}
        <div role="group" aria-labelledby="deposit-presets" className="grid-fit-[150px] gap-2">
          {GUARDRAIL_PRESETS.map((preset) => (
            <ChoiceCard
              key={preset.id}
              size="sm"
              selected={isPresetApplied(form, preset)}
              onSelect={() => applyPreset(preset)}
              title={PRESET_COPY[preset.id]?.label ?? preset.label}
              description={PRESET_COPY[preset.id]?.description ?? preset.summary}
            />
          ))}
        </div>
        <p className="text-caption text-ink-3">
          A preset sets the six rules above and the starting range in step 2.
        </p>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// 5. Automatic moves
// ---------------------------------------------------------------------------------------------

export function AutomaticStep({ autoRebalance }: { autoRebalance: boolean }) {
  return (
    <Card
      className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4"
      aria-labelledby="deposit-auto"
    >
      <div className="flex min-w-0 flex-[1_1_380px] gap-3">
        <StepBadge n={5} />
        <div className="flex min-w-0 flex-col gap-1.5">
          <h2 id="deposit-auto" className="font-display text-title leading-8">
            Move automatically during swaps
          </h2>
          <p id="deposit-auto-help" className="text-pretty text-ink-3 text-sm">
            Your position joins a queue and is rebalanced inside other people's swaps, up to 2
            positions per swap. A failing strategy can never break a swap. Turn this off and moves
            only happen when someone presses Rebalance.
          </p>
        </div>
      </div>
      <Switch
        labelledBy="deposit-auto"
        describedBy="deposit-auto-help"
        checked={autoRebalance}
        onChange={setAutoRebalance}
      />
    </Card>
  );
}

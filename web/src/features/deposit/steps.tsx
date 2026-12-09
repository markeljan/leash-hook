import { Link } from '@tanstack/react-router';
import { Coins } from 'lucide-react';
import { useState } from 'react';
import { EmptyView } from '../../app/states';
import { useCompare, useTelemetry, useTokenBalances, useTokenPrices } from '../../data';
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
import { formatUsd, unitUsd } from '../../lib/usd';
import {
  Card,
  CardHeader,
  Chip,
  ChoiceCard,
  ChoiceGroup,
  Field,
  LoadingState,
  Notice,
  SegmentedPills,
  Skeleton,
  StepBadge,
  Switch,
  Tooltip,
} from '../../ui';
import { SplitBar } from '../../ui/charts';
import {
  applyPreset,
  setAmount,
  setAutoRebalance,
  setBothAmounts,
  setRail,
  setRange,
  setStrategy,
  setTick,
} from './draft';
import {
  bpsToPercentText,
  type DepositFormState,
  depositUsd,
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
import { GuardrailsThumb, RailFigure } from './viz/GuardrailsDiagram';
import { neededHalfSpan, presetSpans, type RailPart } from './viz/guardrailGeometry';
import { RangeBuilder } from './viz/RangeBuilder';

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
  const prices = useTokenPrices();
  const token1Usd = unitUsd(manifest.demoPool.token1Symbol, prices);
  const spacing = spacingOf(manifest);
  const { token0Symbol, token1Symbol } = manifest.demoPool;
  const { tickLower, tickUpper, rails } = form;
  const price = telemetry.data?.latestTick ?? null;
  const twapTick = telemetry.data?.twapTick ?? null;
  const ticks = (telemetry.data?.observations ?? []).map((observation) => observation.tick);

  return (
    <Card className={STEP_CARD} aria-labelledby="deposit-range">
      <CardHeader
        id="deposit-range"
        lead={<StepBadge n={2} />}
        title="Starting range"
        aside={fromCompare ? <Chip tone="info">Copied from your comparison</Chip> : undefined}
      />

      {telemetry.data === undefined && !telemetry.isError ? (
        // The first read is on its way: a block of the chart's height, so nothing jumps.
        <LoadingState label="Reading prices from the chain…" labelHidden>
          <Skeleton shape="panel" className="h-64" />
        </LoadingState>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <ul
              aria-label="Chart legend"
              className="flex flex-wrap gap-x-4 gap-y-1.5 text-caption text-ink-2"
            >
              <li className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="h-0.75 w-4 rounded-marker bg-ink" />
                Price
              </li>
              <li className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-0 w-4 border-cobalt border-t-2 border-dashed"
                />
                Average
              </li>
              <li className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-3 w-4 rounded-swatch border border-lime-edge border-dashed bg-lime-band"
                />
                Your range
              </li>
            </ul>
            <div className="flex flex-wrap items-center gap-2 text-caption">
              {price === null ? null : (
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <span
                    aria-hidden="true"
                    className="size-2.5 rounded-full border border-select bg-lime"
                  />
                  {`Price now ${displayTick(price)}`}
                </span>
              )}
              {token1Usd === null ? null : (
                <span className="text-ink-3 tabular-nums" data-eth-context="">
                  1 {token1Symbol} = {formatUsd(token1Usd)}
                </span>
              )}
            </div>
          </div>
          <RangeBuilder
            ticks={ticks}
            price={price}
            twapTick={twapTick}
            tickLower={tickLower}
            tickUpper={tickUpper}
            spacing={spacing}
            minWidth={rails.minWidth}
            maxWidth={rails.maxWidth}
            token1Usd={token1Usd}
            describe={describeRange(tickLower, tickUpper, price)}
            onChange={(next) => setRange(next.tickLower, next.tickUpper)}
            onBlur={onBlur}
          />
        </>
      )}

      {telemetry.data !== undefined && price === null ? (
        <EmptyView title="No price recorded yet" level={3}>
          The first swap sets it.
        </EmptyView>
      ) : null}

      <p className="flex items-center text-ink-3 text-sm">
        {widthSentence(tickLower, tickUpper, spacing)}
        <Tooltip
          label="About the benchmark"
          content={
            'A benchmark stays at this range forever, so "doing nothing" is measured exactly.'
          }
        />
      </p>

      <div className="grid-fit-[200px] gap-3 border-line border-t pt-4">
        <NumberField
          id="deposit-tick-lower"
          name="tickLower"
          label="Lower tick"
          labelTone="quiet"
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
          labelTone="quiet"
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
  const prices = useTokenPrices();
  const { token0Symbol, token1Symbol } = manifest.demoPool;
  const short = shortTokens(parsed, balances.data, token0Symbol, token1Symbol);
  const usd = depositUsd(form, token0Symbol, token1Symbol, prices);

  const balanceText = (value: bigint | undefined) =>
    `Balance ${value === undefined ? '—' : displayTokenAmount(value, { digits: 2 })}`;
  const usdHelper = (value: number | null) => (value === null ? undefined : formatUsd(value));

  return (
    <Card className={STEP_CARD} aria-labelledby="deposit-amounts">
      <CardHeader
        id="deposit-amounts"
        lead={<StepBadge n={3} />}
        title="Deposit amounts"
        aside={
          isTestnet ? (
            <Link to="/testnet" className={`${HEADER_LINK} gap-1.5`}>
              <Coins size={16} strokeWidth={2.2} aria-hidden="true" />
              Mint demo tokens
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
          helper={usdHelper(usd.usd0)}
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
          helper={usdHelper(usd.usd1)}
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
      {usd.total !== null && usd.total > 0 && usd.usd0 !== null && usd.usd1 !== null ? (
        <div className="flex flex-wrap items-end gap-x-6 gap-y-3 rounded-tile bg-ground p-4">
          <SplitBar
            className="min-w-48 flex-[1_1_16rem]"
            label="Deposit split in USD"
            format={formatUsd}
            parts={[
              { label: token0Symbol, value: usd.usd0, tone: 'cobalt' },
              { label: token1Symbol, value: usd.usd1, tone: 'lime' },
            ]}
          />
          <div className="flex flex-col items-end">
            <span className="text-caption text-ink-3">Total, up to</span>
            <span className="font-display text-figure-sm tabular-nums" data-deposit-total="">
              {formatUsd(usd.total)}
            </span>
          </div>
        </div>
      ) : null}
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
          The deposit would fail.
        </Notice>
      ) : null}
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
  /** The slider's own reach (it grows to the value when the value is past it) and step. */
  slider: { max: number; step: number | 'spacing' };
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
    slider: { max: 2400, step: 'spacing' },
  },
  {
    key: 'maxWidth',
    label: 'Widest range',
    unit: 'ticks',
    step: 'spacing',
    min: 'spacing',
    max: MAX_INT24,
    slider: { max: 2400, step: 'spacing' },
  },
  {
    key: 'maxDrift',
    label: 'Biggest shift per move',
    unit: 'ticks',
    step: 'spacing',
    min: 0,
    max: MAX_INT24,
    slider: { max: 2400, step: 'spacing' },
  },
  {
    key: 'maxMovesPerDay',
    label: 'Moves per day',
    unit: 'per UTC day',
    helper: '0 pauses all moves',
    step: 1,
    min: 0,
    max: MAX_UINT16,
    slider: { max: 24, step: 1 },
  },
  // Edited as a percentage, stored and sent as basis points (shown in the helper).
  {
    key: 'minDeployedBps',
    label: 'Keep at least this much working',
    unit: '%',
    step: 1,
    min: 0,
    max: 100,
    slider: { max: 100, step: 5 },
  },
  {
    key: 'maxTwapDeviation',
    label: 'Stay near the average price',
    unit: 'ticks',
    helper: '0 turns it off',
    step: 20,
    min: 0,
    max: MAX_INT24,
    slider: { max: 1200, step: 20 },
  },
];

const FIELD_BY_KEY = Object.fromEntries(RULE_FIELDS.map((field) => [field.key, field])) as Record<
  keyof GuardrailsConfig,
  RuleField
>;

/** The rows of the step: each drawing with the controls that change it, in contract order. */
const RULE_ROWS: readonly { part: RailPart; keys: readonly (keyof GuardrailsConfig)[] }[] = [
  { part: 'width', keys: ['minWidth', 'maxWidth'] },
  { part: 'drift', keys: ['maxDrift'] },
  { part: 'moves', keys: ['maxMovesPerDay'] },
  { part: 'deploy', keys: ['minDeployedBps'] },
  { part: 'twap', keys: ['maxTwapDeviation'] },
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

interface RuleControlProps {
  field: RuleField;
  value: number;
  spacing: number;
  error: string | undefined;
  onBlur: () => void;
  onActive: (key: keyof GuardrailsConfig | null) => void;
}

/** One rule: the exact number (with its contract term) and a slider for the same value. */
function RuleControl({ field, value, spacing, error, onBlur, onActive }: RuleControlProps) {
  const percent = field.key === 'minDeployedBps';
  const sliderValue = percent ? value / 100 : value;
  const sliderStep = field.slider.step === 'spacing' ? spacing : field.slider.step;
  const sliderMin = field.min === 'spacing' ? spacing : field.min;
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: hover only lights the drawing beside it; the inputs inside are the controls
    <div
      className="flex min-w-0 flex-col gap-1"
      onPointerEnter={() => onActive(field.key)}
      onPointerLeave={() => onActive(null)}
      onFocus={() => onActive(field.key)}
      onBlur={() => onActive(null)}
    >
      <NumberField
        id={`deposit-rule-${field.key}`}
        name={field.key}
        label={field.label}
        unit={field.unit}
        prefix={field.prefix}
        term={field.key}
        helper={percent ? String(value) : field.helper}
        step={field.step === 'spacing' ? spacing : field.step}
        min={field.min === 'spacing' ? spacing : field.min}
        max={field.max}
        value={value}
        onValue={(next) => setRail(field.key, next)}
        toNumber={percent ? percentTextToBps : undefined}
        toText={percent ? bpsToPercentText : undefined}
        onBlur={onBlur}
        error={error}
      />
      <div className="relative h-7 rounded-band outline-offset-2 outline-(--focus-ring) has-[input:focus-visible]:outline-2">
        <input
          type="range"
          aria-label={field.label}
          aria-valuetext={`${percent ? `${sliderValue}%` : value.toLocaleString('en-US')}${percent ? '' : ` ${field.unit}`}`}
          min={sliderMin}
          max={Math.max(field.slider.max, sliderValue)}
          step={sliderStep}
          value={sliderValue}
          data-rule-slider={field.key}
          onChange={(event) => {
            const next = Number(event.currentTarget.value);
            setRail(field.key, percent ? Math.round(next * 100) : next);
          }}
          onBlur={onBlur}
          className="-inset-y-2 absolute inset-x-0 m-0 h-11 w-full cursor-pointer accent-ink outline-none"
        />
      </div>
    </div>
  );
}

export function GuardrailsStep({ form, errors, onBlur }: GuardrailsStepProps) {
  const { manifest } = useNetwork();
  const telemetry = useTelemetry();
  const spacing = spacingOf(manifest);
  const { rails } = form;
  const [active, setActive] = useState<keyof GuardrailsConfig | null>(null);
  const price = telemetry.data?.latestTick ?? null;
  const twapTick = telemetry.data?.twapTick ?? null;
  const input = {
    rails,
    tickLower: form.tickLower,
    tickUpper: form.tickUpper,
    price,
    twapTick,
  };
  // The thumbnails share one scale per part, so presets compare by size; each row of yours
  // has its own, grown in steps, so its bands stay readable.
  const thumbSpans = presetSpans(GUARDRAIL_PRESETS);

  return (
    <Card className={STEP_CARD} aria-labelledby="deposit-rules">
      <CardHeader
        id="deposit-rules"
        lead={<StepBadge n={4} />}
        title="Guardrails"
        description="Enforced on-chain. A move that breaks one never happens."
        aside={
          <Link to="/compare" className={HEADER_LINK}>
            Test in Compare
          </Link>
        }
      />

      <div className="flex flex-col gap-2.5">
        <span className="flex items-center font-semibold">
          <span id="deposit-presets">Presets</span>
          <Tooltip content="Sets all six rules and the starting range." />
        </span>
        {/* biome-ignore lint/a11y/useSemanticElements: a fieldset would need a legend; the label above names the group */}
        <div
          role="group"
          aria-labelledby="deposit-presets"
          className="grid grid-cols-2 gap-2 sm:grid-cols-4"
        >
          {GUARDRAIL_PRESETS.map((preset) => (
            <ChoiceCard
              key={preset.id}
              size="sm"
              selected={isPresetApplied(form, preset)}
              onSelect={() => applyPreset(preset)}
              title={PRESET_COPY[preset.id]?.label ?? preset.label}
              footer={
                <>
                  {/* The drawing is decoration: screen readers get the preset in words. */}
                  <span className="sr-only">
                    {`, ${PRESET_COPY[preset.id]?.description ?? preset.summary}`}
                  </span>
                  <GuardrailsThumb
                    spans={thumbSpans}
                    input={{
                      rails: preset.rails,
                      tickLower: preset.tickLower,
                      tickUpper: preset.tickUpper,
                      price: null,
                      twapTick: null,
                    }}
                  />
                </>
              }
            />
          ))}
        </div>
      </div>

      <div className="flex flex-col divide-y divide-line">
        {RULE_ROWS.map((row) => {
          const isActive = active !== null && row.keys.includes(active);
          return (
            <div
              key={row.part}
              data-rule-row={row.part}
              className="grid grid-cols-1 items-center gap-x-5 gap-y-2 py-4 first:pt-1 md:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]"
            >
              <div className="flex min-w-0 flex-col gap-3">
                {row.keys.map((key) => (
                  <RuleControl
                    key={key}
                    field={FIELD_BY_KEY[key]}
                    value={rails[key]}
                    spacing={spacing}
                    error={errors[key]}
                    onBlur={onBlur}
                    onActive={setActive}
                  />
                ))}
              </div>
              <RailFigure
                part={row.part}
                input={input}
                halfSpan={neededHalfSpan(input, row.part)}
                active={isActive}
                widthFocus={
                  active === 'minWidth' ? 'narrowest' : active === 'maxWidth' ? 'widest' : null
                }
              />
            </div>
          );
        })}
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
            Autopilot
          </h2>
          <p id="deposit-auto-help" className="text-pretty text-ink-3 text-sm">
            Rebalances inside other swaps, 2 positions per swap. Off: manual only.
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

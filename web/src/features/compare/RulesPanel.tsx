import { Crosshair, RotateCcw } from 'lucide-react';
import { useId, useState } from 'react';
import { displayTick, displayTickPrice } from '../../lib/display';
import {
  GUARDRAIL_PRESETS,
  maxUsableTick,
  minUsableTick,
  type ValidationErrors,
} from '../../lib/guardrails';
import {
  applySandboxPreset,
  centerSandboxOn,
  resetSandbox,
  type SandboxState,
  setSandboxRail,
  updateSandbox,
} from '../../state';
import {
  Button,
  Card,
  CardHeader,
  ChoiceCard,
  Field,
  Mono,
  Notice,
  Slider,
  Tooltip,
} from '../../ui';
import {
  historyHelper,
  historyText,
  matchingPresetId,
  presetCopy,
  type RailSlider,
  railSliders,
  rangeWidthText,
  tickFromInput,
} from './compareView';

export interface RulesPanelProps {
  /** The shared sandbox (live, not deferred): the Overview chart reads the same range. */
  sandbox: SandboxState;
  /** Field messages of the live sandbox; empty when every rule holds. */
  validation: ValidationErrors;
  /** The pool's tick spacing: step of the tick inputs and of the width sliders. */
  spacing: number;
  /** Tick of the latest recorded price; null while unknown (the centre button is hidden then). */
  latestTick: number | null;
  /** Bounds and value of the history slider (the value is already capped at the safe maximum). */
  minWindow: number;
  maxWindow: number;
  displayWindow: number;
  /** How many strategies are compared: the cap on the history depends on it. */
  candidateCount: number;
}

/** "Your rules": presets, the starting range, the six guardrails and the history to replay. */
export function RulesPanel({
  sandbox,
  validation,
  spacing,
  latestTick,
  minWindow,
  maxWindow,
  displayWindow,
  candidateCount,
}: RulesPanelProps) {
  const id = useId();
  const titleId = `${id}-title`;
  const presetsId = `${id}-presets`;
  const rangeId = `${id}-range`;
  const rangeErrorId = `${id}-range-error`;
  const railsId = `${id}-rails`;
  const selectedPreset = matchingPresetId(sandbox);
  const rangeError = validation.range;

  return (
    <Card className="flex flex-col gap-6" aria-labelledby={titleId}>
      <CardHeader id={titleId} title="Your rules" />

      {/* biome-ignore lint/a11y/useSemanticElements: a fieldset's legend cannot sit in this flex column as drawn */}
      <div role="group" aria-labelledby={presetsId} className="flex flex-col gap-2.5">
        <span id={presetsId} className="font-semibold">
          Presets
        </span>
        <div className="grid-fit-[150px] gap-2">
          {GUARDRAIL_PRESETS.map((preset) => {
            const copy = presetCopy(preset);
            return (
              <ChoiceCard
                key={preset.id}
                size="sm"
                selected={preset.id === selectedPreset}
                onSelect={() => applySandboxPreset(preset)}
                title={copy.title}
                description={copy.description}
              />
            );
          })}
        </div>
      </div>

      {/* biome-ignore lint/a11y/useSemanticElements: a fieldset's legend cannot share a row with the width readout */}
      <div role="group" aria-labelledby={rangeId} className="flex flex-col gap-2.5">
        <div className="flex items-baseline justify-between gap-3">
          <span className="inline-flex items-center">
            <span id={rangeId} className="font-semibold">
              Starting range
            </span>
            <Tooltip
              content={`Ticks move in steps of ${spacing}.`}
              label="About the starting range"
            />
          </span>
          <span className="text-caption text-ink-3 leading-5.5 tabular-nums">
            {rangeWidthText(sandbox.tickLower, sandbox.tickUpper)}
          </span>
        </div>
        <div className="grid-fit-[140px] gap-3">
          <TickField
            label="Lower tick"
            value={sandbox.tickLower}
            spacing={spacing}
            invalid={Boolean(rangeError)}
            describedBy={rangeError ? rangeErrorId : undefined}
            onCommit={(tick) => updateSandbox({ tickLower: tick })}
          />
          <TickField
            label="Upper tick"
            value={sandbox.tickUpper}
            spacing={spacing}
            invalid={Boolean(rangeError)}
            describedBy={rangeError ? rangeErrorId : undefined}
            onCommit={(tick) => updateSandbox({ tickUpper: tick })}
          />
        </div>
        {rangeError ? (
          <div id={rangeErrorId}>
            <Notice tone="error" title={rangeError} />
          </div>
        ) : null}
        {latestTick === null ? null : (
          <Button
            variant="soft"
            fullWidth
            iconStart={<Crosshair size={16} strokeWidth={2.2} aria-hidden="true" />}
            onClick={() => centerSandboxOn(latestTick, spacing)}
          >
            Center on price (tick {displayTick(latestTick)})
          </Button>
        )}
      </div>

      {/* biome-ignore lint/a11y/useSemanticElements: a fieldset's legend cannot sit in this flex column as drawn */}
      <div role="group" aria-labelledby={railsId} className="flex flex-col gap-4.5">
        <span id={railsId} className="font-semibold">
          Guardrails
        </span>
        {railSliders(spacing).map((slider) => (
          <RailSliderRow
            key={slider.key}
            slider={slider}
            value={sandbox.rails[slider.key]}
            error={validation[slider.key]}
          />
        ))}
      </div>

      <div className="border-line border-t pt-5">
        <Slider
          label="History to replay"
          labelWeight="semibold"
          min={minWindow}
          max={maxWindow}
          step={1}
          value={displayWindow}
          onChange={(value) => updateSandbox({ window: value })}
          format={historyText}
          helper={historyHelper(maxWindow, candidateCount)}
        />
      </div>

      <Button
        variant="plain"
        size="sm"
        fullWidth
        iconStart={<RotateCcw size={16} strokeWidth={2.2} aria-hidden="true" />}
        onClick={resetSandbox}
      >
        Reset to defaults
      </Button>
    </Card>
  );
}

interface RailSliderRowProps {
  slider: RailSlider;
  value: number;
  error: string | undefined;
}

/**
 * One guardrail: the plain label and readout, then the contract term in mono (and an ⓘ where
 * the label is not enough). Basis points are read as a percentage, so that rule keeps its raw
 * value after the term. The two width limits push each other (the store does it).
 */
function RailSliderRow({ slider, value, error }: RailSliderRowProps) {
  const term = slider.key;
  const tip = slider.tip ? <Tooltip content={slider.tip} label={`About ${slider.label}`} /> : null;
  return (
    <Slider
      label={slider.label}
      min={slider.min}
      max={slider.max}
      step={slider.step}
      value={value}
      onChange={(next) => setSandboxRail(term, next)}
      format={slider.format}
      tone={slider.tone}
      term={slider.showRaw || tip ? undefined : term}
      helper={
        slider.showRaw || tip ? (
          <>
            <Mono>{term}</Mono>
            {slider.showRaw ? ` ${value}` : null}
            {tip}
          </>
        ) : undefined
      }
      error={
        error ? (
          <>
            <Mono>{term}</Mono> · {error}
          </>
        ) : undefined
      }
    />
  );
}

interface TickFieldProps {
  label: string;
  value: number;
  spacing: number;
  /** The starting range breaks a rule: both tick inputs are marked, the message is shown once. */
  invalid: boolean;
  describedBy: string | undefined;
  onCommit: (tick: number) => void;
}

/**
 * A tick input with the price it stands for. What is typed is kept as text while it still
 * means the stored tick, so a minus sign or a cleared field is not rewritten under the cursor;
 * the stored value follows every keystroke (a cleared field is 0, as before).
 */
function TickField({ label, value, spacing, invalid, describedBy, onCommit }: TickFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft !== null && tickFromInput(draft) === value ? draft : String(value);
  const price = Number.isFinite(value) ? `Price ${displayTickPrice(value)}` : null;

  return (
    <Field
      label={label}
      labelTone="quiet"
      type="number"
      inputMode="numeric"
      step={spacing}
      min={minUsableTick(spacing)}
      max={maxUsableTick(spacing)}
      value={text}
      onChange={(event) => {
        setDraft(event.currentTarget.value);
        onCommit(tickFromInput(event.currentTarget.value));
      }}
      onBlur={() => setDraft(null)}
      // The message belongs to both inputs and is shown once under them: `invalid` marks the
      // field (edge and aria-invalid), the price line stays, and both point at the one message.
      invalid={invalid}
      aria-describedby={describedBy}
      helper={price}
    />
  );
}

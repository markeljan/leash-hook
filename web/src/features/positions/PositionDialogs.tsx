import { type FormEvent, useId, useRef, useState } from 'react';
import { TxError, TxProgress, txBusyLabel, WalletReadinessNotice } from '../../app/states';
import { type HydratedPosition, type TransactionHandle, useTransaction } from '../../data';
import { useNetwork } from '../../hooks/useNetwork';
import { isNonZeroAddress } from '../../lib/format';
import {
  type GuardrailsConfig,
  hasValidationErrors,
  MAX_INT24,
  MAX_UINT16,
  validateGuardrailsAndRange,
} from '../../lib/guardrails';
import {
  getStrategyMetaByAddress,
  STRATEGY_META,
  STRATEGY_ONE_LINERS,
  STRATEGY_ORDER,
  type StrategyKey,
} from '../../lib/strategies';
import {
  Button,
  ChoiceCard,
  ChoiceGroup,
  Dialog,
  Field,
  KeyValue,
  KeyValueList,
  Notice,
} from '../../ui';
import { strategyLabel } from './PositionCard';
import {
  guardrailsRun,
  migrateRun,
  type PositionRun,
  positionActionKey,
  withdrawRun,
} from './positionSteps';
import {
  bpsToPercentInput,
  currentRangeSentence,
  defaultMigrateTarget,
  firstInvalidRail,
  percentInputToBps,
  RAIL_FIELDS,
  type RailField,
  withdrawEstimate,
  worthView,
} from './positionView';

export interface PositionDialogProps {
  open: boolean;
  /** The position the dialog is about. The page keeps it set while the dialog closes. */
  position: HydratedPosition;
  onClose: () => void;
}

/** Starts the run and closes the dialog only when it succeeded; a failure stays in the dialog. */
function runThenClose(tx: TransactionHandle, run: PositionRun, onDone: () => void) {
  void tx.run(run).then((result) => {
    if (result.ok) onDone();
  });
}

/** Steps and failure of the run this dialog started, drawn inside it. */
function DialogRun({ runKey }: { runKey: string }) {
  const { manifest } = useNetwork();
  const tx = useTransaction('positions');
  const { state } = tx;
  if (state.key !== runKey || state.phase === 'idle' || state.phase === 'success') return null;
  return (
    <div className="flex flex-col gap-3">
      <TxProgress state={state} explorerUrl={manifest.explorerUrl} />
      <TxError error={state.error} onDismiss={tx.reset} />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Edit guardrails                                                             */
/* -------------------------------------------------------------------------- */

interface RailFieldMeta {
  label: string;
  unit: string;
  prefix?: string;
  step: (spacing: number) => number;
  min: (spacing: number) => number;
  max: number;
}

const RAIL_FIELD_META: Record<RailField, RailFieldMeta> = {
  minWidth: {
    label: 'Narrowest range',
    unit: 'ticks',
    step: (spacing) => spacing,
    min: (spacing) => spacing,
    max: MAX_INT24,
  },
  maxWidth: {
    label: 'Widest range',
    unit: 'ticks',
    step: (spacing) => spacing,
    min: (spacing) => spacing,
    max: MAX_INT24,
  },
  maxDrift: {
    label: 'Biggest shift per move',
    unit: 'ticks',
    step: (spacing) => spacing,
    min: () => 0,
    max: MAX_INT24,
  },
  maxMovesPerDay: {
    label: 'Moves per day',
    unit: 'a day',
    step: () => 1,
    min: () => 0,
    max: MAX_UINT16,
  },
  // Stored in basis points, typed as a percent: one step is 1%, as the old step of 100 bps was.
  minDeployedBps: {
    label: 'Keep working, at least',
    unit: '%',
    step: () => 1,
    min: () => 0,
    max: 100,
  },
  maxTwapDeviation: {
    label: 'Near the average price',
    unit: 'ticks',
    prefix: '±',
    step: () => 20,
    min: () => 0,
    max: MAX_INT24,
  },
};

export function EditGuardrailsDialog({ open, position, onClose }: PositionDialogProps) {
  const formId = useId();
  const { manifest, strategyLookup, isReady } = useNetwork();
  const tx = useTransaction('positions');
  const held = !isReady;
  const [rails, setRails] = useState<GuardrailsConfig>({ ...position.rails });
  const spacing = manifest.demoPool.tickSpacing || 60;
  const runKey = positionActionKey('rails', position.id);
  const running = tx.isRunning && tx.state.key === runKey;

  // Checked against the range the position holds right now: the contract refuses rules that
  // range does not fit (GuardrailViolated).
  const errors = validateGuardrailsAndRange(rails, spacing, position.tickLower, position.tickUpper);

  function save(event: FormEvent) {
    event.preventDefault();
    if (hasValidationErrors(errors)) {
      const first = firstInvalidRail(errors);
      if (first) document.getElementById(`${formId}-${first}`)?.focus();
      return;
    }
    runThenClose(tx, guardrailsRun(manifest, position.id, rails), onClose);
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Edit guardrails"
      subtitle={`Position #${position.id.toString()} · ${strategyLabel(position.strategy, strategyLookup)}`}
      busy={running}
      footer={
        <>
          <Button onClick={onClose} disabled={running}>
            Cancel
          </Button>
          <Button
            variant="strong"
            type="submit"
            form={formId}
            busy={running}
            busyLabel={txBusyLabel(tx.state)}
            disabled={held || (tx.isRunning && !running)}
          >
            Save guardrails
          </Button>
        </>
      }
    >
      <Notice tone="neutral" announce="off">
        {currentRangeSentence(position)} It has to fit between the narrowest and widest values.
      </Notice>

      <form
        id={formId}
        noValidate
        onSubmit={save}
        className="grid grid-cols-1 gap-x-3 gap-y-3.5 sm:grid-cols-2"
      >
        {RAIL_FIELDS.map((field) => {
          const meta = RAIL_FIELD_META[field];
          const isPercent = field === 'minDeployedBps';
          return (
            <Field
              key={field}
              id={`${formId}-${field}`}
              name={field}
              label={meta.label}
              unit={meta.unit}
              prefix={meta.prefix}
              type="number"
              inputMode={isPercent ? 'decimal' : 'numeric'}
              step={meta.step(spacing)}
              min={meta.min(spacing)}
              max={meta.max}
              value={isPercent ? bpsToPercentInput(rails[field]) : rails[field]}
              error={errors[field]}
              onChange={(event) => {
                const { value } = event.target;
                // A cleared input counts as 0, as it always did.
                const next = isPercent ? percentInputToBps(value) : Number(value);
                setRails((current) => ({ ...current, [field]: next }));
              }}
            />
          );
        })}
      </form>

      {errors.range ? (
        <Notice tone="error" title="Your range would not fit these limits.">
          {errors.range}
        </Notice>
      ) : null}

      <p className="text-caption text-ink-3">
        Set moves per day to 0 to pause all moves at once. Changes apply from the next move.
      </p>

      <WalletReadinessNotice />
      <DialogRun runKey={runKey} />
    </Dialog>
  );
}

/* -------------------------------------------------------------------------- */
/* Switch strategy                                                             */
/* -------------------------------------------------------------------------- */

export function SwitchStrategyDialog({ open, position, onClose }: PositionDialogProps) {
  const { manifest, strategyLookup, isReady } = useNetwork();
  const tx = useTransaction('positions');
  const held = !isReady;
  const currentMeta = getStrategyMetaByAddress(position.strategy, strategyLookup);
  const [target, setTarget] = useState<StrategyKey>(() => defaultMigrateTarget(currentMeta.key));
  const runKey = positionActionKey('migrate', position.id);
  const running = tx.isRunning && tx.state.key === runKey;
  const run = migrateRun(manifest, position.id, target);
  const worth = worthView(position);
  const { token1Symbol } = manifest.demoPool;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Switch strategy"
      subtitle={`Position #${position.id.toString()}`}
      busy={running}
      footer={
        <>
          <Button onClick={onClose} disabled={running}>
            Cancel
          </Button>
          <Button
            variant="strong"
            busy={running}
            busyLabel={txBusyLabel(tx.state)}
            disabled={held || (tx.isRunning && !running)}
            disabledReason={run === null ? 'Not on this network' : undefined}
            onClick={() => {
              if (run) runThenClose(tx, run, onClose);
            }}
          >
            Settle and switch
          </Button>
        </>
      }
    >
      <p className="text-pretty text-ink-2 text-sm">
        First we settle up with the current strategy: it is paid only on what it earned above your
        benchmark. Then the benchmark starts fresh for the new one.
      </p>

      <ChoiceGroup
        label="New strategy"
        size="sm"
        value={target}
        onChange={setTarget}
        disabled={running}
        className="flex flex-col gap-2"
      >
        {STRATEGY_ORDER.map((key) => {
          const address = manifest.strategies[key];
          return (
            <ChoiceCard
              key={key}
              value={key}
              title={STRATEGY_META[key].shortName}
              description={STRATEGY_ONE_LINERS[key]}
              current={address.toLowerCase() === position.strategy.toLowerCase()}
              disabled={!isNonZeroAddress(address)}
              showCheck
            />
          );
        })}
      </ChoiceGroup>

      <Notice tone="neutral" announce="off">
        <KeyValueList variant="plain">
          <KeyValue label="Gain above benchmark so far" tone={worth.hasGain ? 'positive' : 'ink'}>
            {worth.gainText} {token1Symbol}
          </KeyValue>
          <KeyValue
            label={`Fee to ${strategyLabel(position.strategy, strategyLookup)} (${worth.feePercent})`}
          >
            {worth.feeText} {token1Symbol}
          </KeyValue>
        </KeyValueList>
      </Notice>

      <WalletReadinessNotice />
      <DialogRun runKey={runKey} />
    </Dialog>
  );
}

/* -------------------------------------------------------------------------- */
/* Withdraw                                                                    */
/* -------------------------------------------------------------------------- */

export function WithdrawDialog({ open, position, onClose }: PositionDialogProps) {
  const keepRef = useRef<HTMLButtonElement>(null);
  const { manifest, isReady } = useNetwork();
  const tx = useTransaction('positions');
  const held = !isReady;
  const runKey = positionActionKey('withdraw', position.id);
  const running = tx.isRunning && tx.state.key === runKey;
  const estimate = withdrawEstimate(position);
  const { token0Symbol, token1Symbol } = manifest.demoPool;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      kind="alertdialog"
      title={`Withdraw position #${position.id.toString()}?`}
      initialFocus={keepRef}
      busy={running}
      footer={
        <>
          <Button ref={keepRef} variant="outline" onClick={onClose} disabled={running}>
            Keep position
          </Button>
          <Button
            variant="danger-solid"
            busy={running}
            busyLabel={txBusyLabel(tx.state)}
            disabled={held || (tx.isRunning && !running)}
            onClick={() => runThenClose(tx, withdrawRun(manifest, position.id), onClose)}
          >
            Yes, withdraw
          </Button>
        </>
      }
    >
      <p className="text-pretty text-ink-2 text-sm">
        This closes the position and its benchmark, pays the strategy its fee if it earned one, and
        sends everything else back to your wallet. You cannot undo it, but you can open a new
        position at any time.
      </p>

      <KeyValueList>
        <KeyValue label="Range">{estimate.rangeText}</KeyValue>
        <KeyValue label="Worth about">
          {estimate.worthText} {token1Symbol}
        </KeyValue>
        <KeyValue label={`Strategy fee (${estimate.feePercent} of gain)`}>
          {estimate.feeText} {token1Symbol}
        </KeyValue>
        <KeyValue label="You get back, about" total>
          {estimate.backText} {token1Symbol}
        </KeyValue>
      </KeyValueList>

      <p className="text-caption text-ink-3">
        Paid out as {token0Symbol} and {token1Symbol}. Estimates use the average price and can shift
        slightly before it confirms.
      </p>

      <WalletReadinessNotice />
      <DialogRun runKey={runKey} />
    </Dialog>
  );
}

import { useRef, useState } from 'react';
import { NetworkUnreachable, NotDeployed } from '../../app/states';
import { useTelemetry, useTransaction } from '../../data';
import { useNetwork } from '../../hooks/useNetwork';
import type { ValidationErrors } from '../../lib/guardrails';
import { Card, Split, SplitMain, SplitSide } from '../../ui';
import { planDeposit } from './depositSteps';
import { markSubmitted, useDepositDraft } from './draft';
import { parseDepositAmounts, validateDepositForm } from './model';
import { type FormProblem, ReviewAside } from './ReviewAside';
import { AmountsStep, AutomaticStep, GuardrailsStep, RangeStep, StrategyStep } from './steps';

const NO_ERRORS: ValidationErrors = {};

/** Everything under the page header of "Open a position". */
export function DepositScreen() {
  const { isReady } = useNetwork();
  if (!isReady) {
    // No contracts on this network: there is no pool to deposit into, so no form either.
    return (
      <Card>
        <NotDeployed />
      </Card>
    );
  }
  return <DepositForm />;
}

function DepositForm() {
  const { manifest, poolKey } = useNetwork();
  const telemetry = useTelemetry();
  const tx = useTransaction('deposit');
  const draft = useDepositDraft();
  const { form } = draft;
  const stepsRef = useRef<HTMLDivElement>(null);

  // One flag for the whole form, as before: messages show after the first blur or the first
  // press of the button, and are forgotten when the network or the hook changes.
  const [touched, setTouched] = useState(false);
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const scope = `${manifest.chainId}:${manifest.leashHook}`;
  const [seenScope, setSeenScope] = useState(scope);
  if (scope !== seenScope) {
    setSeenScope(scope);
    setTouched(false);
    setProblem(null);
  }

  const validation = validateDepositForm(form, manifest);
  const parsed = parseDepositAmounts(form.amount0, form.amount1);
  const shown = touched ? validation : NO_ERRORS;

  const touch = () => setTouched(true);

  function clearFailure() {
    setProblem(null);
    if (tx.state.phase === 'error') tx.reset();
  }

  function submit() {
    setTouched(true);
    setProblem(null);
    // The form's own checks first, in the old order. A missing wallet and a wallet on another
    // network are the runner's to answer; the notice above the button already says both.
    const plan = planDeposit(form, { manifest, poolKey });
    if (!plan.ok) {
      if (tx.state.phase === 'error') tx.reset();
      setProblem({ message: plan.message, term: plan.term });
      const container = stepsRef.current;
      window.requestAnimationFrame(() => {
        const target =
          plan.reason === 'rules'
            ? container?.querySelector<HTMLElement>('[aria-invalid="true"]')
            : plan.reason === 'amounts'
              ? document.getElementById('deposit-amount0')
              : null;
        target?.focus();
      });
      return;
    }
    markSubmitted();
    // Never rejects; the outcome is in `tx.state`. Everything is refetched afterwards.
    void tx.run({ key: 'deposit', steps: plan.steps, successMessage: plan.successMessage });
  }

  return (
    <Split>
      <SplitMain className="flex flex-col gap-4">
        {telemetry.isError && telemetry.data === undefined ? (
          <Card>
            <NetworkUnreachable />
          </Card>
        ) : null}
        <div ref={stepsRef} className="flex flex-col gap-4">
          <StrategyStep strategyKey={form.strategyKey} />
          <RangeStep
            form={form}
            fromCompare={draft.fromCompare}
            error={shown.range}
            onBlur={touch}
          />
          <AmountsStep
            form={form}
            parsed={parsed}
            error={touched ? (parsed.error ?? undefined) : undefined}
            onBlur={touch}
            onEdit={clearFailure}
          />
          <GuardrailsStep form={form} errors={shown} onBlur={touch} />
          <AutomaticStep autoRebalance={form.autoRebalance} />
        </div>
      </SplitMain>
      <SplitSide basis={360}>
        <ReviewAside
          draft={draft}
          parsed={parsed}
          tx={tx}
          problem={problem}
          onSubmit={submit}
          onDismissProblem={() => setProblem(null)}
        />
      </SplitSide>
    </Split>
  );
}

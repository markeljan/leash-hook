import { Link } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import type { DeploymentManifest } from '../../generated/deployments';
import { useNetwork } from '../../hooks/useNetwork';
import {
  type ChainOverride,
  sanitizeChainOverride,
  validateChainOverride,
} from '../../lib/overrides';
import { Button, buttonClass, Card, CardHeader, Chip, cn, Field, Notice } from '../../ui';
import { type OverrideKey, overrideFields, saveOutcomeOf } from './settingsModel';

const TITLE_ID = 'settings-override-title';

/**
 * "Custom node and contracts": the saved override of the selected network.
 *
 * The form starts from what is saved for the network and starts over when the network
 * changes (the old modal reloaded it each time it opened). Saving and resetting go through
 * `useNetwork()`, which writes `localStorage['leash.overrides.v1']` and moves the manifest,
 * the read client and every query at once.
 */
export function OverrideCard() {
  const { chainId, chainName, baseManifest, activeOverride, saveOverride, resetOverride } =
    useNetwork();

  return (
    <Card padding={28} className="flex flex-col gap-5" aria-labelledby={TITLE_ID}>
      <CardHeader
        id={TITLE_ID}
        title="Custom node and contracts"
        description="For developers. Leave a field blank to use the built-in deployment shown in grey. Saved in this browser only."
        // The artboard holds the text column to 600px, which leaves the chip its place at the top.
        maxWidth={600}
        asideAlign="start"
        aside={
          <Chip tone="neutral-strong">
            Applies to {chainName} ({chainId})
          </Chip>
        }
      />
      <OverrideForm
        key={chainId}
        chainName={chainName}
        baseManifest={baseManifest}
        savedOverride={activeOverride}
        onSave={saveOverride}
        onReset={resetOverride}
      />
    </Card>
  );
}

type FormOutcome = 'saved' | 'cleared' | 'reset';

const OUTCOME_TITLE: Record<FormOutcome, string> = {
  saved: 'Saved for this browser.',
  cleared: 'Nothing to save.',
  reset: 'Back to the built-in deployment.',
};

function outcomeDetail(outcome: FormOutcome, chainName: string): string {
  if (outcome === 'saved') return `The app now uses your values on ${chainName}.`;
  if (outcome === 'cleared') {
    return `Every field is blank, so the app uses the built-in deployment on ${chainName}.`;
  }
  return `Nothing is saved for ${chainName} in this browser any more.`;
}

interface OverrideFormProps {
  chainName: string;
  /** The selected network's manifest without the override: the grey placeholders. */
  baseManifest: DeploymentManifest;
  savedOverride: ChainOverride | undefined;
  onSave: (next: ChainOverride) => void;
  onReset: () => void;
}

function OverrideForm({
  chainName,
  baseManifest,
  savedOverride,
  onSave,
  onReset,
}: OverrideFormProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const [form, setForm] = useState<ChainOverride>(() => savedOverride ?? {});
  const [touched, setTouched] = useState<Partial<Record<OverrideKey, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [outcome, setOutcome] = useState<FormOutcome | null>(null);

  const errors = validateChainOverride(form);
  const fields = overrideFields(baseManifest);

  function change(key: OverrideKey, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
    setOutcome(null);
  }

  function save() {
    setSubmitted(true);
    if (Object.keys(errors).length > 0) {
      setOutcome(null);
      // After the errors are on screen, put the caret in the first field that has one.
      window.requestAnimationFrame(() => {
        formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      });
      return;
    }
    onSave(form);
    // What is stored is trimmed, with blank fields dropped: show exactly that.
    setForm(sanitizeChainOverride(form));
    setTouched({});
    setSubmitted(false);
    setOutcome(saveOutcomeOf(form));
  }

  function reset() {
    onReset();
    setForm({});
    setTouched({});
    setSubmitted(false);
    setOutcome('reset');
  }

  return (
    <form
      ref={formRef}
      noValidate
      className="flex flex-col gap-5"
      aria-labelledby={TITLE_ID}
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <div className="grid-fit-[380px] gap-x-5 gap-y-4">
        {fields.map((field) => {
          const showError = (submitted || touched[field.key] === true) && errors[field.key];
          return (
            <Field
              key={field.key}
              mono
              className={cn('min-w-0', field.wide && 'col-span-full')}
              label={field.label}
              name={field.key}
              type={field.type}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={form[field.key] ?? ''}
              placeholder={field.placeholder}
              error={showError || undefined}
              onBlur={() => setTouched((current) => ({ ...current, [field.key]: true }))}
              onChange={(event) => change(field.key, event.target.value)}
            />
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-5">
        <Button variant="plain" onClick={reset}>
          Reset to built-in
        </Button>
        <span className="flex-auto" />
        <Link to="/" className={buttonClass({ variant: 'ghost' })}>
          Cancel
        </Link>
        <Button variant="strong" padding="roomy" type="submit" className="max-sm:w-full">
          Save for this browser
        </Button>
      </div>

      {outcome ? (
        <Notice
          tone={outcome === 'saved' ? 'success' : 'info'}
          announce="polite"
          title={OUTCOME_TITLE[outcome]}
          onDismiss={() => setOutcome(null)}
        >
          {outcomeDetail(outcome, chainName)}
        </Notice>
      ) : null}
    </form>
  );
}

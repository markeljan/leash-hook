import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import type { DeploymentManifest } from '../generated/deployments';
import {
  validateChainOverride,
  type ChainOverride,
} from '../lib/overrides';
import { ModalDialog } from './ModalDialog';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  manifest: DeploymentManifest;
  baseManifest: DeploymentManifest;
  activeOverride?: ChainOverride;
  onSave: (override: ChainOverride) => void;
  onReset: () => void;
}

export function SettingsModal({
  open,
  onClose,
  manifest,
  baseManifest,
  activeOverride,
  onSave,
  onReset,
}: SettingsModalProps) {
  const idPrefix = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [form, setForm] = useState<ChainOverride>(() => activeOverride ?? {});
  const [touchedFields, setTouchedFields] = useState<
    Partial<Record<keyof ChainOverride, boolean>>
  >({});
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (open) {
      setForm(activeOverride ?? {});
      setTouchedFields({});
      setSubmitted(false);
    }
  }, [open, activeOverride]);

  const errors = useMemo(() => validateChainOverride(form), [form]);
  const hasErrors = Object.keys(errors).length > 0;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (hasErrors) {
      window.requestAnimationFrame(() => {
        const firstInvalid = formRef.current?.querySelector<HTMLElement>(
          '[aria-invalid="true"]',
        );
        firstInvalid?.focus();
      });
      return;
    }
    onSave(form);
    onClose();
  };

  const fields: Array<{
    key: keyof ChainOverride;
    label: string;
    placeholder: string;
  }> = [
    { key: 'rpcUrl', label: 'RPC Endpoint URL', placeholder: baseManifest.rpcUrl },
    { key: 'leashHook', label: 'LeashHook Address', placeholder: baseManifest.leashHook },
    { key: 'backtester', label: 'Backtester Address', placeholder: baseManifest.backtester },
    { key: 'swapRouter', label: 'DemoPoolRouter Address', placeholder: baseManifest.swapRouter },
    { key: 'poolId', label: 'Demo PoolId (bytes32)', placeholder: baseManifest.demoPool.poolId },
    { key: 'currency0', label: 'Currency0 Address', placeholder: baseManifest.demoPool.currency0 },
    { key: 'currency1', label: 'Currency1 Address', placeholder: baseManifest.demoPool.currency1 },
    { key: 'hold', label: 'HoldStrategy Address', placeholder: baseManifest.strategies.hold },
    {
      key: 'trailing',
      label: 'TrailingRangeStrategy Address',
      placeholder: baseManifest.strategies.trailing,
    },
    {
      key: 'volatility',
      label: 'VolatilityWidthStrategy Address',
      placeholder: baseManifest.strategies.volatility,
    },
  ];

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={`Network Overrides · ${manifest.network} (${manifest.chainId})`}
      subtitle="Optional browser-local overrides for RPC URL or custom deployed contracts. Blank fields inherit deployments/*.json."
    >
      <form
        ref={formRef}
        onSubmit={handleSubmit}
        noValidate
        className="space-y-3"
      >
        {fields.map((field) => {
          const inputId = `${idPrefix}-${field.key}`;
          const errId = `${inputId}-err`;
          const showErr =
            (submitted || Boolean(touchedFields[field.key])) &&
            Boolean(errors[field.key]);
          return (
            <div key={field.key} className="flex flex-col gap-1">
              <label
                htmlFor={inputId}
                className="text-xs font-medium text-ink-secondary"
              >
                {field.label}
              </label>
              <input
                id={inputId}
                name={field.key}
                type={field.key === 'rpcUrl' ? 'url' : 'text'}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={form[field.key] ?? ''}
                placeholder={field.placeholder}
                aria-invalid={showErr}
                aria-describedby={showErr ? errId : undefined}
                onBlur={() =>
                  setTouchedFields((prev) => ({ ...prev, [field.key]: true }))
                }
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, [field.key]: e.target.value }))
                }
                className="w-full min-w-0 rounded-md border border-border-subtle bg-canvas px-3 py-2 font-numeric text-xs text-ink-primary placeholder:text-ink-muted focus:border-cyan-400"
              />
              {showErr ? (
                <span id={errId} className="text-[11px] text-rose-300">
                  {errors[field.key]}
                </span>
              ) : null}
            </div>
          );
        })}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-4">
          <button
            type="button"
            onClick={() => {
              onReset();
              setForm({});
              setTouchedFields({});
              setSubmitted(false);
              onClose();
            }}
            className="rounded-md border border-border-subtle bg-panel-elevated px-3 py-2 text-xs font-medium text-ink-secondary transition hover:border-border-strong hover:text-ink-primary"
          >
            Reset to Manifest Defaults
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-border-subtle px-3 py-2 text-xs font-medium text-ink-secondary hover:text-ink-primary"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-md bg-emerald-400 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-300"
            >
              Apply Overrides
            </button>
          </div>
        </div>
      </form>
    </ModalDialog>
  );
}

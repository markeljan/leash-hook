import { Check, Copy } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { cn } from './cn';

/** Shortens an address or hash: `lead` characters, an ellipsis, `tail` characters. */
export function shortenAddress(value: string, lead = 6, tail = 4): string {
  if (value.length <= lead + tail + 1) return value;
  return `${value.slice(0, lead)}…${value.slice(-tail)}`;
}

/** Writes text to the clipboard. Resolves false when the browser refuses. */
export async function copyText(text: string): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.clipboard) return false;
  return navigator.clipboard.writeText(text).then(
    () => true,
    () => false,
  );
}

export interface AddressTextProps {
  /** The full address or hash. */
  address: string;
  /** Show it shortened (default) or in full (`break-all`). */
  short?: boolean;
  /** Explorer URL. When set the address is a link that opens in a new tab. */
  href?: string;
  /** Words before the address inside the same mono run: "Contract". */
  prefix?: ReactNode;
  /** Adds a copy button after the address. */
  copy?: boolean;
  /** What the address is, for the accessible names: "LeashHook contract". Default "address". */
  name?: string;
  /** 13px (default) or 12px. */
  size?: 13 | 12;
  className?: string;
}

/** An address in JetBrains Mono: shortened, optionally a link to the explorer, optionally copyable. */
export function AddressText({
  address,
  short = true,
  href,
  prefix,
  copy = false,
  name = 'address',
  size = 13,
  className,
}: AddressTextProps) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const shown = short ? shortenAddress(address) : address;
  const textClass = cn(
    'font-mono',
    size === 13 ? 'text-caption' : 'text-micro',
    !short && 'break-all',
  );
  const body = (
    <>
      {prefix === undefined || prefix === null ? null : <>{prefix} </>}
      {/* The full value is what assistive tech reads; the short form is what is drawn. */}
      {short ? (
        <>
          <span aria-hidden="true">{shown}</span>
          <span className="sr-only">{address}</span>
        </>
      ) : (
        shown
      )}
    </>
  );
  const text =
    href === undefined ? (
      <span className={textClass} title={short ? address : undefined}>
        {body}
      </span>
    ) : (
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        className={textClass}
        title={short ? address : undefined}
      >
        {body}
        <span className="sr-only"> (opens the block explorer in a new tab)</span>
      </a>
    );

  if (!copy) return className ? <span className={className}>{text}</span> : text;

  return (
    <span className={cn('inline-flex items-center gap-1.5', className)}>
      {text}
      <button
        type="button"
        aria-label={copied ? `Copied ${name}` : `Copy ${name}`}
        onClick={() => {
          void copyText(address).then((ok) => {
            if (ok) setCopied(true);
          });
        }}
        className="relative inline-flex size-7 flex-none items-center justify-center rounded-full border-0 bg-transparent text-ink-3 before:absolute before:-inset-2 hover:bg-ground hover:text-ink"
      >
        {copied ? (
          <Check size={14} strokeWidth={2.6} aria-hidden="true" className="text-positive" />
        ) : (
          <Copy size={14} strokeWidth={2} aria-hidden="true" />
        )}
      </button>
      <span role="status" className="sr-only">
        {copied ? `Copied ${name}` : ''}
      </span>
    </span>
  );
}

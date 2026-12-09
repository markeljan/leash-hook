import { type ReactNode, useSyncExternalStore } from 'react';
import { cn } from './cn';
import { Notice } from './Notice';

export type ToastTone = 'success' | 'success-strong' | 'info' | 'warning' | 'error';

export interface ToastOptions {
  /** Default 'info'. */
  tone?: ToastTone;
  /** What happened, in plain words. A string, because it is also read out. */
  title: string;
  /** The rest of the message. Also read out. */
  description?: string;
  /** Contract error name, shown in mono. */
  code?: string;
  /** A link or button inside the toast ("View position"). */
  action?: ReactNode;
  /** Milliseconds until it goes away. 0 keeps it until dismissed. Default 6000; errors default to 0. */
  duration?: number;
  /** Reuse an id to replace a toast that is already showing (progress then result). */
  id?: string;
}

export interface ToastRecord extends Required<Pick<ToastOptions, 'tone' | 'title' | 'duration'>> {
  id: string;
  description?: string;
  code?: string;
  action?: ReactNode;
}

/** At most this many toasts show at once; older ones are dropped. */
export const TOAST_LIMIT = 4;
const DEFAULT_DURATION = 6000;

let records: readonly ToastRecord[] = [];
let nextId = 1;
let paused = false;
const listeners = new Set<() => void>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();

function emit() {
  for (const listener of listeners) listener();
}

function clearTimer(id: string) {
  const timer = timers.get(id);
  if (timer !== undefined) {
    clearTimeout(timer);
    timers.delete(id);
  }
}

function startTimer(record: ToastRecord) {
  clearTimer(record.id);
  if (paused || record.duration <= 0) return;
  timers.set(
    record.id,
    setTimeout(() => dismiss(record.id), record.duration),
  );
}

function show(options: ToastOptions): string {
  const tone = options.tone ?? 'info';
  const id = options.id ?? `toast-${nextId++}`;
  const record: ToastRecord = {
    id,
    tone,
    title: options.title,
    description: options.description,
    code: options.code,
    action: options.action,
    duration: options.duration ?? (tone === 'error' ? 0 : DEFAULT_DURATION),
  };
  const kept = records.filter((existing) => existing.id !== id);
  const dropped = kept.slice(0, Math.max(0, kept.length + 1 - TOAST_LIMIT));
  for (const old of dropped) clearTimer(old.id);
  records = [...kept.slice(dropped.length), record];
  startTimer(record);
  emit();
  return id;
}

function dismiss(id: string) {
  clearTimer(id);
  if (!records.some((record) => record.id === id)) return;
  records = records.filter((record) => record.id !== id);
  emit();
}

function clear() {
  for (const record of records) clearTimer(record.id);
  if (records.length === 0) return;
  records = [];
  emit();
}

function setPaused(next: boolean) {
  if (paused === next) return;
  paused = next;
  if (paused) {
    for (const record of records) clearTimer(record.id);
  } else {
    for (const record of records) startTimer(record);
  }
}

type ToneShortcut = (title: string, options?: Omit<ToastOptions, 'title' | 'tone'>) => string;

function shortcut(tone: ToastTone): ToneShortcut {
  return (title, options) => show({ ...options, title, tone });
}

/**
 * The toast API. It is a plain module object, so it also works outside React
 * (inside a transaction runner, for example).
 */
export const toast = {
  show,
  success: shortcut('success'),
  /** Lime, for the moments that matter: a position opened. */
  celebrate: shortcut('success-strong'),
  info: shortcut('info'),
  warning: shortcut('warning'),
  error: shortcut('error'),
  dismiss,
  clear,
} as const;

export type ToastApi = typeof toast;

/** The same API as `toast`, for components that prefer a hook. */
export function useToast(): ToastApi {
  return toast;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return records;
}

/** The toasts that are showing, oldest first. */
export function useToasts(): readonly ToastRecord[] {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

function spoken(record: ToastRecord): string {
  return [record.title, record.description].filter(Boolean).join(' ');
}

export interface ToastRegionProps {
  /** Accessible name of the region. Default "Notifications". */
  label?: string;
  className?: string;
}

/**
 * Mount once, near the end of the app shell. It draws the toasts at the bottom right (full width on
 * a phone) and announces each new one through two always-present live regions: polite for most,
 * assertive for errors. Hovering or focusing the stack pauses the timers.
 */
export function ToastRegion({ label = 'Notifications', className }: ToastRegionProps) {
  const toasts = useToasts();
  const latestPolite = toasts.findLast((record) => record.tone !== 'error');
  const latestError = toasts.findLast((record) => record.tone === 'error');
  return (
    <>
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {latestPolite ? <span key={latestPolite.id}>{spoken(latestPolite)}</span> : null}
      </div>
      <div role="alert" aria-live="assertive" aria-atomic="true" className="sr-only">
        {latestError ? <span key={latestError.id}>{spoken(latestError)}</span> : null}
      </div>
      <section
        aria-label={label}
        onPointerEnter={() => setPaused(true)}
        onPointerLeave={() => setPaused(false)}
        onFocus={() => setPaused(true)}
        onBlur={() => setPaused(false)}
        className={cn(
          'pointer-events-none fixed inset-x-4 bottom-4 z-50 flex flex-col gap-2 sm:left-auto sm:w-96',
          className,
        )}
      >
        {toasts.map((record) => (
          <Notice
            key={record.id}
            tone={record.tone}
            title={record.title}
            code={record.code}
            actions={record.action}
            announce="off"
            onDismiss={() => dismiss(record.id)}
            className="on-light pointer-events-auto border-edge border-frame starting:translate-y-2 starting:opacity-0 transition-[opacity,translate] duration-200"
          >
            {record.description}
          </Notice>
        ))}
      </section>
    </>
  );
}

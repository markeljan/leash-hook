import { X } from 'lucide-react';
import { type ReactNode, type RefObject, useEffect, useId, useRef } from 'react';
import { IconButton } from './Button';
import { cn } from './cn';

export interface DialogProps {
  open: boolean;
  /** Called when the person asks to close: the close button, Escape, or a click on the backdrop. */
  onClose: () => void;
  title: ReactNode;
  /** One line under the title: "Position #3 · TrailingRange". */
  subtitle?: ReactNode;
  /** 'alertdialog' for a destructive confirmation. Default 'dialog'. */
  kind?: 'dialog' | 'alertdialog';
  children?: ReactNode;
  /** The actions row, right aligned: Cancel first, then the confirming button. */
  footer?: ReactNode;
  /** Element to focus on open. Default: the first focusable element (the safe choice in an alertdialog is the "keep" button). */
  initialFocus?: RefObject<HTMLElement | null>;
  /** While true (a transaction is pending) Escape, the backdrop and the close button do nothing. */
  busy?: boolean;
  /** Accessible name of the close button. Default "Close". */
  closeLabel?: string;
  /** id of an element that describes the dialog. */
  describedBy?: string;
  className?: string;
}

function restoreFocus(openerRef: RefObject<HTMLElement | null>) {
  const opener = openerRef.current;
  openerRef.current = null;
  if (opener?.isConnected) opener.focus();
}

/**
 * A modal dialog on the native `<dialog>` element: the browser traps focus and makes the page
 * inert, Escape and the backdrop close it, and focus returns to whatever opened it.
 */
export function Dialog({
  open,
  onClose,
  title,
  subtitle,
  kind = 'dialog',
  children,
  footer,
  initialFocus,
  busy = false,
  closeLabel = 'Close',
  describedBy,
  className,
}: DialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const closedByEffect = useRef(false);
  const pressStartedOnBackdrop = useRef(false);
  const titleId = useId();

  // biome-ignore lint/correctness/useExhaustiveDependencies: initialFocus is read once, when the dialog opens
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      openerRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dialog.showModal();
      const target = initialFocus?.current;
      if (target) target.focus();
      else if (!dialog.contains(document.activeElement) || document.activeElement === dialog) {
        // Engines that do not move focus on showModal(): go to the first focusable element.
        const first = dialog.querySelector<HTMLElement>(
          'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
        );
        (first ?? dialog).focus();
      }
    } else if (!open && dialog.open) {
      closedByEffect.current = true;
      dialog.close();
      restoreFocus(openerRef);
    }
  }, [open]);

  // Unmounting while open must not leave the page inert or focus stranded.
  useEffect(() => {
    const dialog = dialogRef.current;
    return () => {
      if (dialog?.open) {
        dialog.close();
        restoreFocus(openerRef);
      }
    };
  }, []);

  const requestClose = () => {
    if (!busy) onClose();
  };

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the click is for the backdrop; its keyboard twin is Escape, handled by onCancel
    <dialog
      ref={dialogRef}
      role={kind === 'alertdialog' ? 'alertdialog' : undefined}
      aria-labelledby={titleId}
      aria-describedby={describedBy}
      aria-busy={busy ? true : undefined}
      tabIndex={-1}
      onCancel={(event) => {
        // Escape. React state decides whether the dialog closes.
        event.preventDefault();
        requestClose();
      }}
      onClose={(event) => {
        if (closedByEffect.current) {
          // Our own close(): focus is already back and state already says closed.
          closedByEffect.current = false;
          return;
        }
        if (event.currentTarget.open) return;
        // Closed by the browser (a second Escape, form method="dialog").
        restoreFocus(openerRef);
        if (open) onClose();
      }}
      onPointerDown={(event) => {
        pressStartedOnBackdrop.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        // Only a press that starts and ends on the backdrop closes: dragging a selection out does not.
        const onBackdrop = event.target === event.currentTarget && pressStartedOnBackdrop.current;
        pressStartedOnBackdrop.current = false;
        if (onBackdrop) requestClose();
      }}
      className="on-light fixed inset-0 m-0 size-full max-h-none max-w-none overflow-y-auto bg-transparent p-4 text-ink backdrop:bg-ink/25 in-data-[theme=dark]:backdrop:bg-scrim/60 open:flex"
    >
      <div
        data-dialog-panel=""
        className={cn(
          'm-auto flex w-full max-w-dialog flex-col gap-4.5 rounded-dialog border-edge border-frame bg-surface p-5 sm:p-7',
          className,
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <h2 id={titleId} className="font-display text-title-lg">
              {title}
            </h2>
            {subtitle === undefined || subtitle === null ? null : (
              <span className="text-ink-3 text-sm">{subtitle}</span>
            )}
          </div>
          <IconButton label={closeLabel} onClick={requestClose} className="-mt-2 -mr-2">
            <X size={18} strokeWidth={2.2} aria-hidden="true" />
          </IconButton>
        </div>
        {children}
        {footer === undefined || footer === null ? null : (
          <div className="flex flex-wrap justify-end gap-2 pt-1">{footer}</div>
        )}
      </div>
    </dialog>
  );
}

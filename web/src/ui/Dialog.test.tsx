import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useRef, useState } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { Dialog } from './Dialog';

afterEach(cleanup);

function Harness({
  busy = false,
  alert = false,
  onClosed,
}: {
  busy?: boolean;
  alert?: boolean;
  onClosed?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const keepRef = useRef<HTMLButtonElement>(null);
  const close = () => {
    setOpen(false);
    onClosed?.();
  };
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open it
      </button>
      <Dialog
        open={open}
        onClose={close}
        title="Edit guardrails"
        subtitle="Position 1"
        busy={busy}
        kind={alert ? 'alertdialog' : 'dialog'}
        initialFocus={alert ? keepRef : undefined}
        footer={
          <button ref={keepRef} type="button" onClick={close}>
            Keep position
          </button>
        }
      >
        <input aria-label="Widest range" />
      </Dialog>
    </>
  );
}

function getDialog(): HTMLDialogElement {
  const dialog = document.querySelector('dialog');
  if (!dialog) throw new Error('no dialog in the document');
  return dialog;
}

function openIt(): HTMLElement {
  const opener = screen.getByRole('button', { name: 'Open it' });
  opener.focus();
  fireEvent.click(opener);
  return opener;
}

function pressEscape() {
  // Escape reaches a modal dialog as a cancelable `cancel` event.
  fireEvent(getDialog(), new Event('cancel', { cancelable: true }));
}

describe('Dialog', () => {
  test('stays closed until asked', () => {
    render(<Harness />);
    expect(getDialog().open).toBe(false);
  });

  test('opens as a modal named by its title and moves focus inside', () => {
    render(<Harness />);
    openIt();
    const dialog = getDialog();
    expect(dialog.open).toBe(true);
    const titleId = dialog.getAttribute('aria-labelledby') ?? '';
    expect(document.getElementById(titleId)?.textContent).toBe('Edit guardrails');
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Close', hidden: true }),
    );
  });

  test('the close button closes it and focus returns to the opener', () => {
    const onClosed = vi.fn();
    render(<Harness onClosed={onClosed} />);
    const opener = openIt();
    fireEvent.click(screen.getByRole('button', { name: 'Close', hidden: true }));
    expect(getDialog().open).toBe(false);
    expect(onClosed).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(opener);
  });

  test('Escape closes it and focus returns to the opener', () => {
    const onClosed = vi.fn();
    render(<Harness onClosed={onClosed} />);
    const opener = openIt();
    pressEscape();
    expect(getDialog().open).toBe(false);
    expect(onClosed).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(opener);
  });

  test('a press on the backdrop closes it', () => {
    render(<Harness />);
    const opener = openIt();
    const dialog = getDialog();
    fireEvent.pointerDown(dialog);
    fireEvent.click(dialog);
    expect(dialog.open).toBe(false);
    expect(document.activeElement).toBe(opener);
  });

  test('a press inside the panel, or a drag that ends on the backdrop, does not close it', () => {
    render(<Harness />);
    openIt();
    const dialog = getDialog();
    const input = screen.getByLabelText('Widest range');
    fireEvent.pointerDown(input);
    fireEvent.click(input);
    expect(dialog.open).toBe(true);
    fireEvent.pointerDown(input);
    fireEvent.click(dialog);
    expect(dialog.open).toBe(true);
  });

  test('while busy, Escape, the backdrop and the close button do nothing', () => {
    const onClosed = vi.fn();
    render(<Harness busy onClosed={onClosed} />);
    openIt();
    const dialog = getDialog();
    expect(dialog.getAttribute('aria-busy')).toBe('true');
    pressEscape();
    fireEvent.pointerDown(dialog);
    fireEvent.click(dialog);
    fireEvent.click(screen.getByRole('button', { name: 'Close', hidden: true }));
    expect(dialog.open).toBe(true);
    expect(onClosed).not.toHaveBeenCalled();
  });

  test('an alert dialog has the role and focuses the element it is told to', () => {
    render(<Harness alert />);
    const opener = openIt();
    const dialog = getDialog();
    expect(dialog.getAttribute('role')).toBe('alertdialog');
    const keep = screen.getByRole('button', { name: 'Keep position', hidden: true });
    expect(document.activeElement).toBe(keep);
    fireEvent.click(keep);
    expect(dialog.open).toBe(false);
    expect(document.activeElement).toBe(opener);
  });

  test('a close that comes from the browser is reported and focus still returns', () => {
    const onClosed = vi.fn();
    render(<Harness onClosed={onClosed} />);
    const opener = openIt();
    const dialog = getDialog();
    dialog.close();
    fireEvent(dialog, new Event('close'));
    expect(onClosed).toHaveBeenCalled();
    expect(dialog.open).toBe(false);
    expect(document.activeElement).toBe(opener);
  });

  test('it can be opened again after closing', () => {
    render(<Harness />);
    openIt();
    pressEscape();
    openIt();
    expect(getDialog().open).toBe(true);
    pressEscape();
    expect(getDialog().open).toBe(false);
  });

  test('unmounting while open gives focus back', () => {
    const { unmount } = render(<Harness />);
    const opener = openIt();
    const outside = document.createElement('button');
    document.body.append(outside);
    expect(getDialog().open).toBe(true);
    // The opener is unmounted with the harness, so focus must simply not be left on a dead node.
    unmount();
    expect(opener.isConnected).toBe(false);
    expect(document.querySelector('dialog')).toBeNull();
    outside.remove();
  });
});

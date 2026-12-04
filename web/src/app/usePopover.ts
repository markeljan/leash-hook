import { type RefObject, useEffect } from 'react';

/**
 * Closing behaviour for a small panel anchored to a button (the wallet menu). While `open`, it
 * closes on Escape (focus goes back to the button), on a press outside `rootRef`, and when focus
 * arrives somewhere outside it (Tab). `rootRef` is the element that wraps button and panel.
 *
 * The component owns the state and the refs and passes them in: a hook that hands refs back in
 * an object makes React Compiler skip the component that uses it.
 */
export function usePopoverDismiss(
  open: boolean,
  setOpen: (open: boolean) => void,
  rootRef: RefObject<HTMLElement | null>,
  triggerRef: RefObject<HTMLElement | null>,
) {
  useEffect(() => {
    if (!open) return;
    // Used for a press and for focus arriving somewhere: both close when outside.
    const onOutside = (event: Event) => {
      if (event.target instanceof Node && rootRef.current?.contains(event.target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener('pointerdown', onOutside);
    document.addEventListener('focusin', onOutside);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onOutside);
      document.removeEventListener('focusin', onOutside);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, setOpen, rootRef, triggerRef]);
}

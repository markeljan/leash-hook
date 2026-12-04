import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { TOAST_LIMIT, ToastRegion, toast, useToast } from './toast';

beforeEach(() => {
  vi.useFakeTimers();
  toast.clear();
});

afterEach(() => {
  cleanup();
  toast.clear();
  vi.useRealTimers();
});

let seen: ReturnType<typeof useToast> | null = null;

function Probe() {
  const api = useToast();
  useEffect(() => {
    seen = api;
  }, [api]);
  return null;
}

const polite = () => screen.getByRole('status');
const assertive = () => screen.getByRole('alert');
const stack = () => screen.getByRole('region', { name: 'Notifications' });

describe('toasts', () => {
  test('the two live regions are there before anything is shown', () => {
    render(<ToastRegion />);
    expect(polite().getAttribute('aria-live')).toBe('polite');
    expect(assertive().getAttribute('aria-live')).toBe('assertive');
    expect(polite().textContent).toBe('');
    expect(assertive().textContent).toBe('');
  });

  test('a toast is drawn and read out politely', () => {
    render(<ToastRegion />);
    act(() => {
      toast.success('Fees claimed.', { description: 'They are in your wallet now.' });
    });
    expect(polite().textContent).toBe('Fees claimed. They are in your wallet now.');
    expect(assertive().textContent).toBe('');
    expect(within(stack()).getByText('Fees claimed.')).toBeTruthy();
    // The drawn toast is not a second live region, so it is not read twice.
    expect(within(stack()).queryByRole('status')).toBeNull();
    expect(within(stack()).queryByRole('alert')).toBeNull();
  });

  test('an error is read out at once, with its contract name shown', () => {
    render(<ToastRegion />);
    act(() => {
      toast.error('That move was not allowed.', { code: 'RateLimited' });
    });
    expect(assertive().textContent).toBe('That move was not allowed.');
    expect(polite().textContent).toBe('');
    expect(within(stack()).getByText('RateLimited')).toBeTruthy();
  });

  test('a toast goes away by itself, an error stays', () => {
    render(<ToastRegion />);
    act(() => {
      toast.info('A move is ready.');
      toast.error('That move was not allowed.');
    });
    act(() => {
      vi.advanceTimersByTime(5999);
    });
    expect(within(stack()).queryByText('A move is ready.')).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(within(stack()).queryByText('A move is ready.')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(600_000);
    });
    expect(within(stack()).getByText('That move was not allowed.')).toBeTruthy();
  });

  test('a duration can be set, and 0 keeps the toast', () => {
    render(<ToastRegion />);
    act(() => {
      toast.show({ title: 'Short', duration: 1000 });
      toast.show({ title: 'Sticky', duration: 0 });
    });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(within(stack()).queryByText('Short')).toBeNull();
    expect(within(stack()).getByText('Sticky')).toBeTruthy();
  });

  test('the dismiss button removes its toast', () => {
    render(<ToastRegion />);
    act(() => {
      toast.error('First problem.');
      toast.error('Second problem.');
    });
    const first = within(stack()).getByText('First problem.');
    const notice = first.closest('div[class*="rounded-tile"]');
    if (!(notice instanceof HTMLElement)) throw new Error('toast box not found');
    fireEvent.click(within(notice).getByRole('button', { name: 'Dismiss' }));
    expect(within(stack()).queryByText('First problem.')).toBeNull();
    expect(within(stack()).getByText('Second problem.')).toBeTruthy();
  });

  test('toast.dismiss and toast.clear work from outside React', () => {
    render(<ToastRegion />);
    let id = '';
    act(() => {
      id = toast.info('One');
      toast.info('Two');
    });
    act(() => {
      toast.dismiss(id);
    });
    expect(within(stack()).queryByText('One')).toBeNull();
    expect(within(stack()).getByText('Two')).toBeTruthy();
    act(() => {
      toast.clear();
    });
    expect(within(stack()).queryByText('Two')).toBeNull();
    expect(polite().textContent).toBe('');
  });

  test('showing with the same id replaces the toast', () => {
    render(<ToastRegion />);
    act(() => {
      toast.info('Sending…', { id: 'tx', duration: 0 });
    });
    act(() => {
      toast.success('Sent.', { id: 'tx' });
    });
    expect(within(stack()).queryByText('Sending…')).toBeNull();
    expect(within(stack()).getByText('Sent.')).toBeTruthy();
    expect(polite().textContent).toBe('Sent.');
  });

  test('only the newest few are kept', () => {
    render(<ToastRegion />);
    act(() => {
      for (let index = 1; index <= TOAST_LIMIT + 2; index += 1) {
        toast.error(`Problem ${index}`);
      }
    });
    expect(within(stack()).queryByText('Problem 1')).toBeNull();
    expect(within(stack()).queryByText('Problem 2')).toBeNull();
    expect(within(stack()).getByText('Problem 3')).toBeTruthy();
    expect(within(stack()).getByText(`Problem ${TOAST_LIMIT + 2}`)).toBeTruthy();
    expect(assertive().textContent).toBe(`Problem ${TOAST_LIMIT + 2}`);
  });

  test('pointing at the stack pauses the timers', () => {
    render(<ToastRegion />);
    act(() => {
      toast.info('Read me');
    });
    fireEvent.pointerEnter(stack());
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(within(stack()).getByText('Read me')).toBeTruthy();
    fireEvent.pointerLeave(stack());
    act(() => {
      vi.advanceTimersByTime(6000);
    });
    expect(within(stack()).queryByText('Read me')).toBeNull();
  });

  test('useToast hands back the same API', () => {
    render(<Probe />);
    expect(seen).toBe(toast);
  });
});

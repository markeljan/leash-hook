import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { Footer } from './Footer';

afterEach(() => {
  cleanup();
});

test('the footer names the project and links to the deck with a 44px target', () => {
  render(<Footer />);
  expect(screen.getByText('Leash Protocol · built on Uniswap v4 for Unichain')).toBeTruthy();
  const link = screen.getByRole('link', { name: 'Presentation deck' });
  // A static file, loaded by the browser.
  expect(link.getAttribute('href')).toBe('/slides.html');
  // The link's own box is the target: at least 44px tall (measured in Chrome: 121x44), and
  // the margin takes the extra height back out of the footer's layout.
  const classes = link.className.split(' ');
  expect(classes).toContain('min-h-11');
  expect(classes).toContain('inline-flex');
  expect(classes).toContain('-my-2.75');
});

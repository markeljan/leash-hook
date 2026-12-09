import { existsSync } from 'node:fs';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { BrandLogo, chainBrand, TokenLogo, tokenBrand } from './BrandLogo';
import { TokenPair } from './Logo';

afterEach(cleanup);

function images(container: HTMLElement) {
  return Array.from(container.querySelectorAll('img'));
}

describe('BrandLogo', () => {
  test('draws the official file in a fixed box, decorative by default', () => {
    const { container } = render(<BrandLogo name="unichain" />);
    const [img] = images(container);
    expect(img?.getAttribute('src')).toBe('/logos/unichain.svg');
    expect(img?.getAttribute('width')).toBe('16');
    expect(img?.getAttribute('height')).toBe('16');
    expect(img?.getAttribute('alt')).toBe('');
    expect(img?.getAttribute('aria-hidden')).toBe('true');
  });

  test('a title names the mark', () => {
    render(<BrandLogo name="uniswap" size={20} title="Uniswap" />);
    const img = screen.getByRole('img', { name: 'Uniswap' });
    expect(img.getAttribute('width')).toBe('20');
    expect(img.getAttribute('aria-hidden')).toBeNull();
  });

  test('no name draws nothing', () => {
    const { container } = render(<BrandLogo name={null} />);
    expect(container.innerHTML).toBe('');
  });

  test('a mark with a dark file draws both and lets the theme pick one', () => {
    const { container } = render(<BrandLogo name="hype" />);
    const [light, dark] = images(container);
    expect(light?.getAttribute('src')).toBe('/logos/hype.svg');
    expect(light?.className.split(' ')).toContain('[[data-theme=dark]_&]:hidden');
    expect(dark?.getAttribute('src')).toBe('/logos/hype-dark.svg');
    expect(dark?.className.split(' ')).toContain('hidden');
    expect(dark?.className.split(' ')).toContain('[[data-theme=dark]_&]:inline-block');
  });

  test('every file it points at is in public/logos', () => {
    for (const name of [
      'unichain',
      'unichain-sepolia',
      'uniswap',
      'eth',
      'usdc',
      'usdt0',
      'hype',
    ] as const) {
      const { container, unmount } = render(<BrandLogo name={name} />);
      for (const img of images(container)) {
        expect(existsSync(`public${img.getAttribute('src')}`)).toBe(true);
      }
      unmount();
    }
  });
});

describe('token and chain marks', () => {
  test('tokenBrand knows real tokens only', () => {
    expect(tokenBrand('ETH')).toBe('eth');
    expect(tokenBrand(' usdc ')).toBe('usdc');
    expect(tokenBrand('USD₮0')).toBe('usdt0');
    expect(tokenBrand('HYPE')).toBe('hype');
    expect(tokenBrand('LUSD')).toBeNull();
    expect(tokenBrand('LETH')).toBeNull();
    expect(tokenBrand('')).toBeNull();
  });

  test('chainBrand is the Unichain mark, the testnet tile on Sepolia', () => {
    expect(chainBrand(130)).toBe('unichain');
    expect(chainBrand(1301)).toBe('unichain-sepolia');
    expect(chainBrand(31337)).toBeNull();
  });

  test('TokenLogo draws nothing for a symbol without a logo', () => {
    const { container } = render(<TokenLogo symbol="LUSD" />);
    expect(container.innerHTML).toBe('');
    cleanup();
    const known = render(<TokenLogo symbol="USDC" size={20} />);
    expect(images(known.container)[0]?.getAttribute('src')).toBe('/logos/usdc.svg');
  });

  test('TokenPair shows logos for a real pair and letters for the demo pair', () => {
    const real = render(<TokenPair symbol0="USDC" symbol1="ETH" />);
    expect(images(real.container).map((img) => img.getAttribute('src'))).toEqual([
      '/logos/usdc.svg',
      '/logos/eth.svg',
    ]);
    cleanup();
    const demo = render(<TokenPair symbol0="LUSD" symbol1="LETH" />);
    expect(images(demo.container)).toHaveLength(0);
    expect(demo.container.textContent).toBe('UE');
  });
});

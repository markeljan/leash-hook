import { cn } from './cn';

/**
 * Official marks, served from public/logos (see manifest.json there for sources).
 * `dark` is the file drawn for dark backgrounds, for the marks that need one.
 */
const BRANDS = {
  unichain: { file: 'unichain.svg' },
  'unichain-sepolia': { file: 'unichain-sepolia.svg' },
  uniswap: { file: 'uniswap.svg' },
  eth: { file: 'eth.svg' },
  usdc: { file: 'usdc.svg' },
  usdt0: { file: 'usdt0.svg' },
  hype: { file: 'hype.svg', dark: 'hype-dark.svg' },
} as const satisfies Record<string, { file: string; dark?: string }>;

export type BrandName = keyof typeof BRANDS;

// Real tokens only. The demo tokens (LUSD, LETH) have no logo and get none.
const TOKEN_BRANDS: Record<string, BrandName> = {
  ETH: 'eth',
  USDC: 'usdc',
  USDT0: 'usdt0',
  'USD₮0': 'usdt0',
  HYPE: 'hype',
};

/** The mark of a token symbol, or null when the symbol has no official logo here. */
export function tokenBrand(symbol: string): BrandName | null {
  return TOKEN_BRANDS[symbol.trim().toUpperCase()] ?? null;
}

/** The Unichain mark of a chain id (the testnet tile on Sepolia), or null for any other chain. */
export function chainBrand(chainId: number): BrandName | null {
  if (chainId === 130) return 'unichain';
  if (chainId === 1301) return 'unichain-sepolia';
  return null;
}

export interface BrandLogoProps {
  /** Which mark. Null or undefined renders nothing. */
  name: BrandName | null | undefined;
  /** Pixel size of the square box. Default 16. */
  size?: number;
  /** Accessible name. Without it the mark is decorative: put the brand's name next to it. */
  title?: string;
  className?: string;
}

/**
 * An official logo in a fixed square box, so it never shifts the layout while it loads.
 * A mark with a dark file swaps to it under `data-theme="dark"`, in CSS.
 */
export function BrandLogo({ name, size = 16, title, className }: BrandLogoProps) {
  if (!name) return null;
  const brand: { file: string; dark?: string } = BRANDS[name];
  const image = (file: string, show: string) => (
    <img
      src={`/logos/${file}`}
      width={size}
      height={size}
      alt={title ?? ''}
      aria-hidden={title ? undefined : true}
      decoding="async"
      draggable={false}
      className={cn(show, 'flex-none object-contain', className)}
    />
  );
  if (brand.dark === undefined) return image(brand.file, 'inline-block');
  return (
    <>
      {image(brand.file, 'inline-block [[data-theme=dark]_&]:hidden')}
      {image(brand.dark, 'hidden [[data-theme=dark]_&]:inline-block')}
    </>
  );
}

export interface TokenLogoProps extends Omit<BrandLogoProps, 'name'> {
  /** A token symbol, for example "USDC". An unknown symbol renders nothing. */
  symbol: string;
}

/** The official logo of a token, by symbol. */
export function TokenLogo({ symbol, ...rest }: TokenLogoProps) {
  return <BrandLogo name={tokenBrand(symbol)} {...rest} />;
}

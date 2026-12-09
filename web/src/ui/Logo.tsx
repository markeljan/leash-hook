import { BrandLogo, tokenBrand } from './BrandLogo';
import { cn } from './cn';

export type LogoVariant = 'ink' | 'lime' | 'outline';

export interface LogoMarkProps {
  /** Pixel size. Default 34. */
  size?: number;
  /** ink: lime glyph on an ink tile (primary). lime: ink glyph on lime, 1px ink keyline. outline: ink glyph on white. */
  variant?: LogoVariant;
  /** The heavier drawing made for 16px (favicon size). */
  small?: boolean;
  /** Accessible name. Without it the mark is decorative (aria-hidden). */
  title?: string;
  className?: string;
}

// SVG art uses the brand colours directly: ink, lime and white.
const INK = '#10131A';
const LIME = '#C8F03C';

/** The mark: a handle ring, a line, a dot. 34 unit grid, tile radius 10. */
export function LogoMark({
  size = 34,
  variant = 'ink',
  small = false,
  title,
  className,
}: LogoMarkProps) {
  const glyph = variant === 'ink' ? LIME : INK;
  const stroke = small ? 3.4 : 2.6;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 34 34"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className={cn('flex-none', className)}
    >
      {variant === 'ink' ? (
        <rect width="34" height="34" rx="10" fill={INK} />
      ) : (
        <rect
          x="0.5"
          y="0.5"
          width="33"
          height="33"
          rx="9.5"
          fill={variant === 'lime' ? LIME : '#FFFFFF'}
          stroke={INK}
          strokeWidth="1"
        />
      )}
      <circle
        cx="11"
        cy="11"
        r={small ? 4.6 : 4.2}
        fill="none"
        stroke={glyph}
        strokeWidth={stroke}
      />
      <path
        d="M14 14.2c5.5 1.2 1.2 9.3 7.6 9.6"
        fill="none"
        stroke={glyph}
        strokeWidth={stroke}
        strokeLinecap="round"
      />
      <circle cx="24.4" cy="23.6" r={small ? 3.8 : 3.2} fill={glyph} />
    </svg>
  );
}

export interface LogoProps {
  /** Size of the mark in px. Default 34 (the app header). */
  size?: number;
  variant?: LogoVariant;
  /** Show the "leash" wordmark next to the mark. Default true. */
  wordmark?: boolean;
  className?: string;
}

/**
 * Mark plus the lowercase "leash" wordmark. It is not a link: wrap it in the router link
 * and give that link aria-label="Leash home".
 */
export function Logo({ size = 34, variant = 'ink', wordmark = true, className }: LogoProps) {
  return (
    <span className={cn('inline-flex items-center gap-2.5 text-ink', className)}>
      <LogoMark size={size} variant={variant} />
      {wordmark ? <span className="font-display text-wordmark">leash</span> : null}
    </span>
  );
}

export interface TokenPairProps {
  /** Symbol of token 0, for example "LUSD". */
  symbol0: string;
  /** Symbol of token 1, for example "LETH". */
  symbol1: string;
  className?: string;
}

/**
 * The letter each disc shows: the first character at which the two symbols differ
 * (LUSD / LETH gives U and E), or the first letter when one symbol is a prefix of the other.
 */
export function tokenPairLetters(symbol0: string, symbol1: string): [string, string] {
  const a = symbol0.trim().toUpperCase();
  const b = symbol1.trim().toUpperCase();
  const length = Math.min(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    const charA = a.charAt(index);
    const charB = b.charAt(index);
    if (charA !== charB) return [charA, charB];
  }
  return [a.charAt(0) || '?', b.charAt(0) || '?'];
}

/**
 * Two overlapping 32px discs for a token pair. Decorative: put the pair's name next to it.
 * When both tokens have an official logo the discs are the logos; otherwise they are letters.
 */
export function TokenPair({ symbol0, symbol1, className }: TokenPairProps) {
  const brand0 = tokenBrand(symbol0);
  const brand1 = tokenBrand(symbol1);
  if (brand0 && brand1) {
    return (
      <span aria-hidden="true" className={cn('inline-flex flex-none', className)}>
        <BrandLogo name={brand0} size={32} />
        <BrandLogo name={brand1} size={32} className="-ml-2" />
      </span>
    );
  }
  const [letter0, letter1] = tokenPairLetters(symbol0, symbol1);
  return (
    <span aria-hidden="true" className={cn('inline-flex flex-none', className)}>
      <span className="inline-flex size-8 items-center justify-center rounded-full bg-ink font-semibold text-caption text-white">
        {letter0}
      </span>
      <span className="-ml-2 inline-flex size-8 items-center justify-center rounded-full border-edge border-ink bg-lime font-semibold text-caption text-ink">
        {letter1}
      </span>
    </span>
  );
}

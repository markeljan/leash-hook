import type { ReactNode } from 'react';
import { cn } from '../ui';
import { Footer } from './Footer';

export interface PageProps {
  /** Space between the page's sections, as drawn: 32 Overview, 28 Compare / Open a position / Testnet tools, 24 My positions / Network settings. */
  gap?: 24 | 28 | 32;
  /** `page` is the 1288px app width; `narrow` is the 1000px column of Network settings. */
  width?: 'page' | 'narrow';
  /** The shared footer closes the page. Network settings is drawn without it. */
  footer?: boolean;
  className?: string;
  children: ReactNode;
}

const GAP: Record<NonNullable<PageProps['gap']>, string> = {
  24: 'gap-6',
  28: 'gap-7',
  32: 'gap-8',
};

/**
 * Page width, side padding and vertical rhythm. Every route renders exactly one, as its outermost
 * element; the shell provides `<main>` around it.
 */
export function Page({ gap = 28, width = 'page', footer = true, className, children }: PageProps) {
  return (
    <div
      className={cn(
        'mx-auto flex w-full flex-col px-4 pt-6 pb-10 sm:px-6 sm:pt-8 sm:pb-14',
        width === 'narrow' ? 'max-w-narrow' : 'max-w-page',
        GAP[gap],
        className,
      )}
    >
      {children}
      {footer ? <Footer /> : null}
    </div>
  );
}

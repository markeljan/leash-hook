import { Link, useRouterState } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import { cn, navPillClass } from '../ui';
import { NAV_ITEMS } from './nav';

/** Scrolls the strip sideways (never the page) until the item is fully in view. */
function revealInStrip(strip: HTMLElement, item: HTMLElement) {
  const edge = 16;
  const stripBox = strip.getBoundingClientRect();
  const itemBox = item.getBoundingClientRect();
  if (itemBox.left < stripBox.left + edge) {
    strip.scrollLeft -= stripBox.left + edge - itemBox.left;
  } else if (itemBox.right > stripBox.right - edge) {
    strip.scrollLeft += itemBox.right - (stripBox.right - edge);
  }
}

/**
 * Main navigation. One row of pills; when they do not fit (a phone) the row scrolls sideways
 * inside itself, and the current page's pill is brought into view. The router marks the current
 * page with aria-current="page", which is also what styles it.
 */
export function MainNav({ className }: { className?: string }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const current = NAV_ITEMS.find((item) =>
    item.to === '/' ? pathname === '/' : pathname.startsWith(item.to),
  )?.to;
  const strip = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const box = strip.current;
    if (!box || !current) return;
    const item = box.querySelector<HTMLElement>(`[data-nav="${current}"]`);
    if (item) revealInStrip(box, item);
  }, [current]);

  return (
    <nav aria-label="Main" className={cn('min-w-0', className)}>
      {/* The padding leaves room for the focus ring, which a scrolling box would otherwise clip. */}
      <div
        ref={strip}
        className="-mx-4 -my-1.5 flex gap-1 overflow-x-auto px-4 py-1.5 [scrollbar-width:none] sm:-mx-1.5 sm:px-1.5 xl:flex-wrap"
      >
        {NAV_ITEMS.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            data-nav={item.to}
            // "/" is a prefix of every path, so the Overview link has to match exactly.
            activeOptions={{ exact: item.to === '/', includeSearch: false }}
            className={cn(navPillClass, 'flex-none whitespace-nowrap')}
          >
            {item.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}

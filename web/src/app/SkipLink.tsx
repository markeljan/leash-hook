import type { MouseEvent } from 'react';
import { MAIN_CONTENT_ID } from './nav';

function focusMain(event: MouseEvent<HTMLAnchorElement>) {
  const main = document.getElementById(MAIN_CONTENT_ID);
  if (!main) return;
  // Move focus without putting a fragment in the URL (the address stays a clean deep link).
  event.preventDefault();
  main.focus();
  main.scrollIntoView();
}

/** First stop of the page: off screen until it has focus, then it lands on the page content. */
export function SkipLink() {
  return (
    <a
      href={`#${MAIN_CONTENT_ID}`}
      onClick={focusMain}
      className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-control focus:border-edge focus:border-ink focus:bg-surface focus:px-4 focus:font-semibold focus:text-ink focus:no-underline"
    >
      Skip to main content
    </a>
  );
}

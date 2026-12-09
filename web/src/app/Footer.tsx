import { BrandLogo } from '../ui';

/** Closes every page except Network settings. Rendered by `<Page>`. */
export function Footer() {
  return (
    <footer className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 border-line border-t pt-6 text-ink-3 text-sm leading-5.5">
      <span>
        Leash Protocol · built on <BrandLogo name="uniswap" className="mr-1 align-[-3px]" />
        Uniswap v4 for <BrandLogo name="unichain" className="mr-1 align-[-3px]" />
        Unichain
      </span>
      {/* A static file in public/, not a route: a plain link, so the browser loads it. */}
      {/* The link's own box is the 44px target. The negative margin gives back the 11px it adds
          above and below the 22px line, so the footer is as tall as drawn. */}
      <a
        href="/slides.html"
        className="-my-2.75 inline-flex min-h-11 items-center rounded-control font-medium"
      >
        Presentation deck
      </a>
    </footer>
  );
}

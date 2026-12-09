import { Link } from '@tanstack/react-router';
import { TriangleAlert } from 'lucide-react';
import { useNetworkStatus } from '../data';
import { useNetwork } from '../hooks/useNetwork';
import { isChainOverrideApplied } from '../lib/overrides';
import { BrandLogo, chainBrand, cn, StatusDot } from '../ui';

/** What the marker on the pill means, for the tooltip and for screen readers. */
export const CUSTOM_VALUES_LABEL = 'Custom values in use';

// There is no class merging: anything that differs between the two states lives in the state's
// own list, never in the shared one.
const PILL =
  'relative inline-flex min-h-11 items-center gap-2 rounded-full px-3.5 text-sm no-underline';
const PILL_IDLE =
  'border border-line bg-surface font-medium text-ink hover:bg-ground hover:text-ink';
const PILL_CURRENT = 'border-edge border-ink bg-ink font-semibold text-white hover:text-white';

/** The sliders glyph of the artboard's network pill. */
function SlidersIcon({ className }: { className?: string }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M4 7h9M19 7h1M4 17h1M11 17h9" />
      <circle cx="16" cy="7" r="2.5" />
      <circle cx="8" cy="17" r="2.5" />
    </svg>
  );
}

/**
 * The app's network (not the wallet's) and whether it is answering. A link to Network settings;
 * on that page it is the current item. Green dot: live. A warning sign replaces the dot when the
 * contracts are not deployed there or the network is not answering, so colour is not the only cue.
 *
 * While a value saved in this browser replaces a built-in one for this network, a small amber
 * marker sits on the pill's top right edge (the old header button read "Overrides" then). It is
 * drawn outside the flow, so the pill keeps its width; the words are in the link's name and in
 * the tooltip of the network name. A saved value that is not valid, or one saved for another
 * network, is not in use and shows no marker.
 */
export function NetworkPill() {
  const { chainId, chainName, activeOverride } = useNetwork();
  const status = useNetworkStatus();
  const live = status.kind === 'live';
  const custom = isChainOverrideApplied(activeOverride);

  return (
    <Link
      to="/settings"
      className={PILL}
      activeProps={{ className: PILL_CURRENT }}
      inactiveProps={{ className: PILL_IDLE }}
    >
      {({ isActive }) => (
        <>
          {live ? (
            <StatusDot tone={isActive ? 'lime' : 'positive'} size={8} className="flex-none" />
          ) : (
            <TriangleAlert
              size={14}
              strokeWidth={2.4}
              aria-hidden="true"
              className={cn(
                'flex-none',
                isActive
                  ? 'text-lime'
                  : status.kind === 'offline'
                    ? 'text-negative'
                    : 'text-warning',
              )}
            />
          )}
          <BrandLogo name={chainBrand(chainId)} />
          <span className="whitespace-nowrap" title={custom ? CUSTOM_VALUES_LABEL : undefined}>
            <span className="sr-only">Network: </span>
            {chainName}
            <span className="sr-only">
              , {status.label}
              {custom ? `, ${CUSTOM_VALUES_LABEL.toLowerCase()}` : null}. Network settings
            </span>
          </span>
          <SlidersIcon
            className={cn(
              'hidden flex-none sm:block xl:hidden 2xl:block',
              isActive ? 'text-white' : 'text-ink-3',
            )}
          />
          {custom ? (
            // On the pill's outline, clear of the name and the sliders icon. The white ring
            // keeps it apart from the pill's edge, also on the ink pill of /settings.
            <span
              aria-hidden="true"
              data-custom-values-marker=""
              className="absolute top-0 right-0 size-3 rounded-full border-2 border-surface bg-warning"
            />
          ) : null}
        </>
      )}
    </Link>
  );
}

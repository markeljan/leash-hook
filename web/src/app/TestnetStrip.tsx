import { Link } from '@tanstack/react-router';
import { useNetwork } from '../hooks/useNetwork';
import { BrandLogo, chainBrand, StatusDot } from '../ui';

/**
 * The ink strip above the header. Only on a test network (Unichain Sepolia, Local Anvil): it says
 * the tokens are not real and points at the faucet page.
 */
export function TestnetStrip() {
  const { isTestnet, chainId, chainName } = useNetwork();
  if (!isTestnet) return null;
  return (
    <div className="on-ink bg-ink text-caption text-white">
      <div className="mx-auto flex max-w-page flex-wrap items-center justify-center gap-x-3 gap-y-1.5 px-4 py-2.25 sm:px-6">
        {/* The dot sits in the text line, so it stays with the words when they wrap on a phone. */}
        <span className="text-center">
          <StatusDot tone="lime" size={8} className="mr-2 align-middle" />
          Testnet on{' '}
          <BrandLogo name={chainBrand(chainId)} size={14} className="-mt-0.5 mr-1 align-middle" />
          {chainName}. Demo tokens only.
        </span>
        {/* The strip is 36px tall as drawn; the pseudo-element gives the link a 44px target. */}
        <Link
          to="/testnet"
          className="before:-inset-x-2 before:-inset-y-3.25 relative rounded-marker font-semibold text-lime before:absolute hover:text-white"
        >
          Get demo tokens
        </Link>
      </div>
    </div>
  );
}

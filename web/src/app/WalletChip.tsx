import { ChevronDown, Copy, ExternalLink, LogOut, RefreshCw, TriangleAlert } from 'lucide-react';
import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { useNetwork } from '../hooks/useNetwork';
import { explorerAddressUrl } from '../lib/format';
import { AddressText, Button, cn, copyText, shortenAddress, toast } from '../ui';
import { useWallet, type Wallet } from '../wallet';
import { usePopoverDismiss } from './usePopover';

/** Design wording for "this browser has no wallet" (the wallet layer keeps the old sentence). */
const NO_WALLET_TITLE = 'No browser wallet found.';
const NO_WALLET_BODY =
  'You can still explore prices, comparisons and positions. You only need a wallet to deposit or change a position.';

const PILL =
  'inline-flex min-h-11 items-center gap-2 rounded-full bg-surface px-3.5 text-ink text-sm';
const PANEL =
  'absolute inset-x-0 top-full z-40 mt-2 rounded-tile border-edge border-ink bg-surface sm:left-auto sm:w-88';
/** A row of the wallet menu: a full-width, left-aligned ghost button (44px, 14px label). */
const MENU_ROW = {
  variant: 'ghost',
  size: 'sm',
  labelSize: 'sm',
  fullWidth: true,
  align: 'start',
  role: 'menuitem',
  tabIndex: -1,
} as const;
const ICON = { size: 16, strokeWidth: 2.2, 'aria-hidden': true, className: 'flex-none' } as const;

/**
 * The wallet slot of the header, for every wallet status:
 * loading (a neutral placeholder), unavailable (why, and "Try again" when that can help),
 * disconnected ("Connect wallet"), connecting ("Waiting for wallet") and connected (the address,
 * with a menu). Connect and switch failures are shown by `<WalletNotice />` under the header.
 */
export function WalletChip() {
  const wallet = useWallet();

  if (wallet.status === 'unavailable') return <WalletUnavailable wallet={wallet} />;

  if (wallet.status === 'disconnected' || wallet.status === 'connecting') {
    return (
      <Button
        variant="main"
        size="sm"
        busy={wallet.status === 'connecting'}
        busyLabel="Waiting for wallet"
        onClick={() => {
          wallet.clearError();
          void wallet.connect();
        }}
      >
        Connect wallet
      </Button>
    );
  }

  if (wallet.status === 'connected' && wallet.address) {
    return <WalletConnected wallet={wallet} address={wallet.address} />;
  }

  // 'loading': a session may be about to come back, so neither "Connect" nor "No wallet" yet.
  return (
    <span
      role="status"
      aria-busy="true"
      className="inline-flex h-11 w-36 flex-none rounded-full bg-sunken"
    >
      <span className="sr-only">Checking wallet…</span>
    </span>
  );
}

function WalletUnavailable({ wallet }: { wallet: Wallet }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  usePopoverDismiss(open, setOpen, rootRef, triggerRef);
  const panelId = useId();
  const noWallet = wallet.unavailableCode === 'no-browser-wallet';

  return (
    <div ref={rootRef} className="sm:relative">
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen(!open)}
        className={cn(PILL, 'cursor-pointer border border-line-strong font-medium hover:bg-ground')}
      >
        <span className="whitespace-nowrap">
          {noWallet ? 'No wallet found' : 'Wallet unavailable'}
        </span>
        <ChevronDown {...ICON} className={cn('flex-none text-ink-3', open && 'rotate-180')} />
      </button>
      {open ? (
        <div id={panelId} className={cn(PANEL, 'flex flex-col items-start gap-3 p-4')}>
          {noWallet ? (
            <>
              <p className="font-semibold">{NO_WALLET_TITLE}</p>
              <p className="text-ink-2 text-sm">{NO_WALLET_BODY}</p>
            </>
          ) : (
            <p className="text-ink-2 text-sm">{wallet.unavailableReason}</p>
          )}
          {wallet.canRetry ? (
            <Button
              variant="plain"
              size="sm"
              iconStart={<RefreshCw {...ICON} />}
              onClick={() => {
                wallet.clearError();
                void wallet.retry();
              }}
            >
              Try again
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function menuItemsOf(menu: HTMLElement | null): HTMLElement[] {
  return menu ? Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]')) : [];
}

function WalletConnected({ wallet, address }: { wallet: Wallet; address: string }) {
  const { chainId, chainName, manifest } = useNetwork();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  usePopoverDismiss(open, setOpen, rootRef, triggerRef);
  const menuRef = useRef<HTMLDivElement>(null);
  const focusOnOpen = useRef<'first' | 'last'>('first');
  const menuId = useId();

  const short = shortenAddress(address);
  const wrongNetwork = wallet.chainId !== chainId;
  const explorerUrl = explorerAddressUrl(manifest.explorerUrl, address);

  // Opening the menu moves focus into it, as a menu button should.
  useEffect(() => {
    if (!open) return;
    const items = menuItemsOf(menuRef.current);
    (focusOnOpen.current === 'last' ? items.at(-1) : items[0])?.focus();
  }, [open]);

  const openAt = (where: 'first' | 'last') => {
    focusOnOpen.current = where;
    setOpen(true);
  };
  const closeToChip = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const onChipKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      openAt('first');
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      openAt('last');
    }
  };

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const items = menuItemsOf(menuRef.current);
    const index =
      document.activeElement instanceof HTMLElement ? items.indexOf(document.activeElement) : -1;
    let next: HTMLElement | undefined;
    if (event.key === 'ArrowDown') next = items[(index + 1) % items.length];
    else if (event.key === 'ArrowUp') next = items[(index - 1 + items.length) % items.length];
    else if (event.key === 'Home') next = items[0];
    else if (event.key === 'End') next = items.at(-1);
    else return;
    event.preventDefault();
    next?.focus();
  };

  const copyAddress = () => {
    void copyText(address).then((copied) => {
      if (copied) toast.success('Address copied.');
      else toast.error('Could not copy the address.', { description: address });
    });
    closeToChip();
  };

  const switchWallet = () => {
    if (wallet.isSwitchingChain) return;
    wallet.clearError();
    void wallet.switchChain(chainId);
    closeToChip();
  };

  const disconnectWallet = () => {
    setOpen(false);
    void wallet.disconnect();
  };

  return (
    <div ref={rootRef} className="sm:relative">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`Wallet ${short}${wrongNetwork ? ', on another network' : ''}, open wallet menu`}
        onClick={() => (open ? setOpen(false) : openAt('first'))}
        onKeyDown={onChipKeyDown}
        className={cn(PILL, 'cursor-pointer border-edge border-ink font-medium hover:bg-ground')}
      >
        <span className="size-4.5 flex-none rounded-full border-edge border-ink bg-lime" />
        <span className="whitespace-nowrap font-mono text-caption">{short}</span>
        {wrongNetwork ? (
          <TriangleAlert {...ICON} size={14} className="flex-none text-warning" />
        ) : null}
      </button>
      {open ? (
        <div className={cn(PANEL, 'p-2')}>
          <div className="flex flex-col gap-1 px-3 pt-2 pb-3">
            <p className="text-caption text-ink-3">{wallet.connectorName ?? 'Wallet'}</p>
            <AddressText address={address} short={false} size={12} />
            {wrongNetwork ? (
              <p className="flex items-start gap-2 pt-1 text-sm text-warning">
                <TriangleAlert {...ICON} className="mt-0.5 flex-none" />
                <span>
                  Your wallet is on chain {wallet.chainId}. The app is on {chainName}.
                </span>
              </p>
            ) : null}
          </div>
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label="Wallet"
            tabIndex={-1}
            onKeyDown={onMenuKeyDown}
            className="flex flex-col border-line border-t pt-2 outline-none"
          >
            <Button {...MENU_ROW} iconStart={<Copy {...ICON} />} onClick={copyAddress}>
              Copy address
            </Button>
            {explorerUrl ? (
              <Button
                {...MENU_ROW}
                href={explorerUrl}
                target="_blank"
                rel="noreferrer"
                iconStart={<ExternalLink {...ICON} />}
                onClick={() => setOpen(false)}
              >
                <span>
                  View on explorer<span className="sr-only"> (opens in a new tab)</span>
                </span>
              </Button>
            ) : null}
            {wrongNetwork ? (
              // Busy, not disabled: the row keeps its place in the arrow-key order while the
              // wallet is asked, says "Switching…", is aria-disabled and ignores clicks.
              <Button
                {...MENU_ROW}
                iconStart={<RefreshCw {...ICON} />}
                busy={wallet.isSwitchingChain}
                busyLabel="Switching…"
                onClick={switchWallet}
              >
                Switch wallet to {chainName}
              </Button>
            ) : null}
            <Button {...MENU_ROW} iconStart={<LogOut {...ICON} />} onClick={disconnectWallet}>
              Disconnect
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

import { TxError, TxProgress, TxSuccess, txBusyLabel } from '../../app/states';
import { Usd } from '../../app/Usd';
import { useAuthorFees, useTransaction } from '../../data';
import { useNetwork } from '../../hooks/useNetwork';
import { displayTokenAmount } from '../../lib/display';
import { Button, Card, CardHeader, StatTile } from '../../ui';
import { useWallet } from '../../wallet';
import { claimActionKey, claimRun, parsePositionActionKey } from './positionSteps';

const ZERO = 0n;
const HEADING_ID = 'positions-author-fees';

/** Why a claim cannot start, or undefined when it can. The words replace the button's label. */
export function claimBlockedReason(input: {
  isReady: boolean;
  isConnected: boolean;
  owed: bigint | undefined;
  failed: boolean;
}): string | undefined {
  if (!input.isReady) return 'Not live on this network';
  if (!input.isConnected) return 'Connect a wallet';
  if (input.owed === undefined) return input.failed ? 'Could not read' : 'Reading';
  if (input.owed === ZERO) return 'Nothing to claim';
  return undefined;
}

/** "Strategy author fees": what LeashHook owes the wallet, with Claim. */
export function FeeVault() {
  const { manifest, isReady } = useNetwork();
  const wallet = useWallet();
  const fees = useAuthorFees();
  const tx = useTransaction('positions');
  const { state } = tx;
  const { demoPool } = manifest;
  const isConnected = wallet.status === 'connected';
  const held = wallet.status === 'loading' || wallet.status === 'unavailable';
  const claimRunning = parsePositionActionKey(state.key)?.kind === 'claim';

  const items = [
    { symbol: demoPool.token0Symbol, currency: demoPool.currency0, owed: fees.data?.owed0 },
    { symbol: demoPool.token1Symbol, currency: demoPool.currency1, owed: fees.data?.owed1 },
  ];

  return (
    <Card padding={28} className="flex flex-col gap-4" aria-labelledby={HEADING_ID}>
      <CardHeader
        id={HEADING_ID}
        title="Strategy author fees"
        description="Your cut whenever a position on your strategy beats its benchmark."
        className="max-w-intro-md"
      />

      <div className="grid-fit-[280px] gap-3">
        {items.map((item) => {
          const key = claimActionKey(item.symbol);
          const running = tx.isRunning && state.key === key;
          const known = isReady && isConnected && item.owed !== undefined;
          return (
            <StatTile
              key={item.symbol}
              size="md"
              label={`Claimable ${item.symbol}`}
              value={
                known && item.owed !== undefined
                  ? displayTokenAmount(item.owed, { digits: 6 })
                  : '—'
              }
              sub={
                known && item.owed !== undefined && item.owed > ZERO ? (
                  <Usd amount={item.owed} symbol={item.symbol} />
                ) : undefined
              }
              action={
                <Button
                  variant="strong"
                  size="sm"
                  busy={running}
                  busyLabel={txBusyLabel(state)}
                  disabled={held || (tx.isRunning && !running)}
                  disabledReason={claimBlockedReason({
                    isReady,
                    isConnected,
                    owed: item.owed,
                    failed: fees.isError,
                  })}
                  onClick={() => void tx.run(claimRun(manifest, item.currency, item.symbol))}
                >
                  Claim {item.symbol}
                </Button>
              }
            />
          );
        })}
      </div>

      {claimRunning && state.phase !== 'success' ? (
        <div className="flex flex-col gap-3">
          <TxProgress state={state} explorerUrl={manifest.explorerUrl} />
          <TxError error={state.error} onDismiss={tx.reset} />
        </div>
      ) : null}
      {claimRunning && state.phase === 'success' ? (
        <TxSuccess
          title={state.successMessage ?? 'Confirmed on-chain.'}
          hash={state.hash}
          explorerUrl={manifest.explorerUrl}
          onDismiss={tx.reset}
        />
      ) : null}
    </Card>
  );
}

import { Plus } from 'lucide-react';
import { useId } from 'react';
import {
  ErrorNotice,
  TxError,
  TxProgress,
  TxSuccess,
  txBusyLabel,
  WalletReadinessNotice,
} from '../../app/states';
import { type TokenBalances, useTokenBalances, useTransaction } from '../../data';
import { useNetwork } from '../../hooks/useNetwork';
import { displayTokenAmount } from '../../lib/display';
import { Button, Card, CardHeader, Skeleton, StatTile } from '../../ui';
import { useWallet } from '../../wallet';
import { faucetCopyOf, faucetTokensOf } from './model';
import { planFaucet } from './testnetSteps';

/** Shown where a balance would be while there is none to show (no wallet, or the read failed). */
const NO_VALUE = '—';

/**
 * The faucet: mints 1,000 of each demo token to the connected wallet, and shows what the wallet
 * holds. Balances need a wallet; everything else on the screen works without one.
 */
export function FaucetCard() {
  const { manifest, isReady } = useNetwork();
  const wallet = useWallet();
  const balances = useTokenBalances();
  const tx = useTransaction('faucet');
  const { state } = tx;
  const headingId = useId();

  const { token0Symbol, token1Symbol } = manifest.demoPool;
  const tokens = faucetTokensOf(manifest);
  const copy = faucetCopyOf(tokens);
  const plan = planFaucet(manifest);
  const data = balances.data ?? undefined;
  const reading = data === undefined && balances.isLoading;
  const failed = data === undefined && balances.isError;

  function mint() {
    // Never rejects; the outcome is in `tx.state`. Only the balances are asked again.
    void tx.run({
      key: plan.key,
      steps: plan.steps,
      successMessage: plan.successMessage,
      invalidate: plan.invalidate,
    });
  }

  return (
    <Card className="flex flex-col gap-4" aria-labelledby={headingId}>
      <CardHeader
        id={headingId}
        title="Get demo tokens"
        description="Free, unlimited and worth nothing. Perfect for trying things."
      />

      <div className="grid grid-cols-2 gap-3">
        <BalanceTile symbol={token0Symbol} side="bal0" data={data} reading={reading} />
        <BalanceTile symbol={token1Symbol} side="bal1" data={data} reading={reading} />
      </div>
      {reading ? (
        <span role="status" className="sr-only">
          Reading your balances…
        </span>
      ) : null}
      {failed ? (
        <ErrorNotice
          error={balances.error}
          retry={
            <Button variant="plain" size="sm" onClick={() => void balances.refetch()}>
              Try again
            </Button>
          }
        />
      ) : null}

      {/* Nothing, "No wallet connected", or "Wallet on the wrong network". */}
      <WalletReadinessNotice>
        Connect a wallet to see your balances and mint demo tokens.
      </WalletReadinessNotice>

      {/* Enabled with no wallet and on a wrong chain: the runner answers both. */}
      <Button
        variant="strong"
        size="lg"
        fullWidth
        iconStart={<Plus size={18} strokeWidth={2.2} className="text-lime" aria-hidden="true" />}
        busy={tx.isRunning}
        busyLabel={txBusyLabel(state)}
        disabled={
          !isReady ||
          tokens.length === 0 ||
          wallet.status === 'loading' ||
          wallet.status === 'unavailable'
        }
        onClick={mint}
      >
        {copy.action}
      </Button>
      <span className="text-caption text-ink-3">{copy.confirmations}</span>

      {state.phase === 'success' ? null : (
        <TxProgress
          state={state}
          explorerUrl={manifest.explorerUrl}
          walletLabels={plan.walletLabels}
        />
      )}

      <TxError
        error={state.error}
        onDismiss={tx.reset}
        retry={
          <Button variant="plain" size="sm" onClick={mint}>
            Try again
          </Button>
        }
      />

      {state.phase === 'success' ? (
        <TxSuccess
          title={state.successMessage ?? copy.success}
          hash={state.hash}
          explorerUrl={manifest.explorerUrl}
          onDismiss={tx.reset}
        />
      ) : null}
    </Card>
  );
}

function BalanceTile({
  symbol,
  side,
  data,
  reading,
}: {
  symbol: string;
  side: 'bal0' | 'bal1';
  data: TokenBalances | undefined;
  reading: boolean;
}) {
  return (
    <StatTile
      size="md"
      density="compact"
      label={`Your ${symbol}`}
      value={
        data !== undefined ? (
          displayTokenAmount(data[side], { digits: 2 })
        ) : reading ? (
          <Skeleton width={70} className="my-1.5" />
        ) : (
          NO_VALUE
        )
      }
    />
  );
}

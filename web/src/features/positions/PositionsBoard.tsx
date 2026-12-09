import { Link } from '@tanstack/react-router';
import { Eye } from 'lucide-react';
import { useState } from 'react';
import {
  EmptyView,
  LoadingView,
  NetworkUnreachable,
  NoPositions,
  NotDeployed,
  TxSuccess,
  WalletReadinessNotice,
} from '../../app/states';
import { Usd } from '../../app/Usd';
import {
  getTransactionState,
  type HydratedPosition,
  isPositionOwner,
  usePositions,
  useTelemetry,
  useTransaction,
} from '../../data';
import { useNetwork } from '../../hooks/useNetwork';
import { displaySignedTokenAmount, displayTokenAmount, typographicMinus } from '../../lib/display';
import { computeValueDelta } from '../../lib/format';
import { clearPinnedPositions } from '../../state';
import { Button, Card, Chip, StatTile, Trend } from '../../ui';
import { useWallet } from '../../wallet';
import { PositionCard, type PositionDialogKind } from './PositionCard';
import { EditGuardrailsDialog, SwitchStrategyDialog, WithdrawDialog } from './PositionDialogs';
import { PositionsFilter } from './PositionsFilter';
import { parsePositionActionKey, positionActionKey } from './positionSteps';
import { positionsTotal } from './positionView';

/**
 * Your positions summed, when there are two or more to sum: worth now and against doing nothing.
 * Positions pinned by number that another wallet owns are left out.
 */
function PositionsTotalTile({
  positions,
  address,
}: {
  positions: readonly HydratedPosition[];
  address: string | undefined;
}) {
  const { manifest } = useNetwork();
  const symbol = manifest.demoPool.token1Symbol;
  const total = positionsTotal(positions.filter((position) => isPositionOwner(position, address)));
  if (total.counted < 2) return null;
  const delta = computeValueDelta(total.actual, total.bench);
  const diff = total.actual - total.bench;
  return (
    <StatTile
      size="md"
      label={`Your ${total.counted} positions together`}
      value={`${displayTokenAmount(total.actual, { digits: 4 })} ${symbol}`}
      unit={<Usd amount={total.actual} symbol={symbol} />}
      sub={
        <span className="flex flex-wrap items-center gap-x-2">
          <Trend
            direction={delta.sign === 'pos' ? 'up' : delta.sign === 'neg' ? 'down' : 'flat'}
            size="sm"
            icon={delta.sign !== 'flat'}
          >
            {typographicMinus(delta.pctText)} vs doing nothing
          </Trend>
          <span className="text-ink-3 tabular-nums">
            {typographicMinus(displaySignedTokenAmount(diff))} {symbol}
          </span>
          <Usd amount={diff} symbol={symbol} signed />
        </span>
      }
    />
  );
}

export interface PositionsBoardProps {
  /** `pinScopeOf(manifest)`. The page keys this component by it, so a change starts it fresh. */
  scope: string;
}

interface OpenDialog {
  kind: PositionDialogKind;
  position: HydratedPosition;
  open: boolean;
  /** Goes up on every opening, so the dialog's form starts from the position again. */
  nonce: number;
}

/**
 * Everything between the page header and the fee vault: the "Showing" pills, the wallet
 * notice, the list in each of its states, and the three owner dialogs. It renders a fragment
 * so each part is a section of the page.
 */
export function PositionsBoard({ scope }: PositionsBoardProps) {
  const { isReady, manifest } = useNetwork();
  const wallet = useWallet();
  const telemetry = useTelemetry();
  const positions = usePositions();
  const tx = useTransaction('positions');
  const [dialog, setDialog] = useState<OpenDialog | null>(null);

  function openDialog(kind: PositionDialogKind, position: HydratedPosition) {
    setDialog((current) => ({ kind, position, open: true, nonce: (current?.nonce ?? 0) + 1 }));
  }

  function closeDialog() {
    // A failure that was shown inside the dialog goes away with it. Read the live state, not
    // this render's copy: a dialog that failed once and then succeeded closes through a
    // closure made while the error was showing, and must not wipe the success.
    const now = getTransactionState('positions');
    if (
      dialog &&
      now.phase === 'error' &&
      now.key === positionActionKey(dialog.kind, dialog.position.id)
    ) {
      tx.reset();
    }
    setDialog((current) => (current ? { ...current, open: false } : current));
  }

  const data = positions.data;
  const price = telemetry.data ? telemetry.data.latestTick : null;
  const isConnected = wallet.status === 'connected';
  const withdrawn =
    tx.state.phase === 'success' && parsePositionActionKey(tx.state.key)?.kind === 'withdraw';

  let list: React.ReactNode;
  if (!isReady) {
    // No contracts on this network: the reads are off, so this is not "loading".
    list = <NotDeployed />;
  } else if (data === undefined) {
    const failed = positions.isError || (telemetry.isError && telemetry.data === undefined);
    list = failed ? (
      <Card>
        <NetworkUnreachable />
      </Card>
    ) : (
      <LoadingView label="Reading positions from the chain…" shape="cards" />
    );
  } else if (data.positions.length === 0) {
    list =
      positions.pinnedIds.length > 0 ? (
        <Card>
          <EmptyView
            art="positions"
            title="No live position with that number"
            actions={
              <Button variant="strong" onClick={() => clearPinnedPositions(scope)}>
                Clear pins
              </Button>
            }
          >
            It was withdrawn, or never opened.
          </EmptyView>
        </Card>
      ) : (
        <Card>
          <NoPositions />
        </Card>
      );
  } else {
    list = (
      <>
        {data.showingDemoFallback ? (
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-ink-2 text-sm">
            <Chip tone="neutral" icon={<Eye size={14} strokeWidth={2.2} aria-hidden="true" />}>
              Read-only
            </Chip>
            <span>
              {isConnected ? 'No position of yours yet. ' : 'None are yours. '}
              Live positions, best against the benchmark first.
            </span>
            {isConnected ? <Link to="/deposit">Open a position</Link> : null}
          </p>
        ) : (
          <PositionsTotalTile positions={data.positions} address={wallet.address} />
        )}
        {data.positions.map((position) => (
          <PositionCard
            key={position.id.toString()}
            position={position}
            price={price}
            onOpenDialog={openDialog}
            detailsOpen={data.showingDemoFallback}
          />
        ))}
      </>
    );
  }

  return (
    <>
      <PositionsFilter scope={scope} />

      {isReady ? (
        <WalletReadinessNotice>Connect to manage your positions.</WalletReadinessNotice>
      ) : null}

      {withdrawn ? (
        <TxSuccess
          title={tx.state.successMessage ?? 'Confirmed on-chain.'}
          hash={tx.state.hash}
          explorerUrl={manifest.explorerUrl}
          onDismiss={tx.reset}
        />
      ) : null}

      {list}

      {dialog?.kind === 'rails' ? (
        <EditGuardrailsDialog
          key={dialog.nonce}
          open={dialog.open}
          position={dialog.position}
          onClose={closeDialog}
        />
      ) : null}
      {dialog?.kind === 'migrate' ? (
        <SwitchStrategyDialog
          key={dialog.nonce}
          open={dialog.open}
          position={dialog.position}
          onClose={closeDialog}
        />
      ) : null}
      {dialog?.kind === 'withdraw' ? (
        <WithdrawDialog
          key={dialog.nonce}
          open={dialog.open}
          position={dialog.position}
          onClose={closeDialog}
        />
      ) : null}
    </>
  );
}

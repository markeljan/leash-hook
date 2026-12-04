import { Link } from '@tanstack/react-router';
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
import {
  getTransactionState,
  type HydratedPosition,
  usePositions,
  useTelemetry,
  useTransaction,
} from '../../data';
import { useNetwork } from '../../hooks/useNetwork';
import { clearPinnedPositions } from '../../state';
import { Button, Card } from '../../ui';
import { useWallet } from '../../wallet';
import { PositionCard, type PositionDialogKind } from './PositionCard';
import { EditGuardrailsDialog, SwitchStrategyDialog, WithdrawDialog } from './PositionDialogs';
import { PositionsFilter } from './PositionsFilter';
import { parsePositionActionKey, positionActionKey } from './positionSteps';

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
            Nothing is open under the number you looked up. It may have been withdrawn, or never
            opened.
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
          <p className="text-ink-2 text-sm">
            {isConnected
              ? 'Your wallet has no position in this pool yet. '
              : 'None of these are yours. '}
            These are the first live positions in the pool, shown read-only: anyone can rebalance
            them, only their owners can change them.{' '}
            {isConnected ? <Link to="/deposit">Open a position</Link> : null}
          </p>
        ) : null}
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
        <WalletReadinessNotice>
          You can look at every position and compare strategies without one. Connect a wallet to see
          your own positions, and to rebalance, change or withdraw.
        </WalletReadinessNotice>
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

import { useRef, useState } from 'react';
import { HeroArt, SpotNoPositions, SpotNoWallet, SpotOffline } from '../../art';
import {
  Button,
  Card,
  Chip,
  Dialog,
  EmptyState,
  Field,
  KeyValue,
  KeyValueList,
  LoadingState,
  Logo,
  LogoMark,
  Notice,
  PageHeader,
  Skeleton,
  Spinner,
  Split,
  SplitMain,
  SplitSide,
  StepItem,
  StepList,
  TokenPair,
  useToast,
} from '..';
import { Note, Row, Section, Sub } from './parts';

type OpenDialog = 'none' | 'edit' | 'withdraw' | 'pending';

export function DialogMatrix() {
  const [open, setOpen] = useState<OpenDialog>('none');
  const [waiting, setWaiting] = useState(true);
  const keepRef = useRef<HTMLButtonElement>(null);
  const close = () => setOpen('none');

  return (
    <Section title="Dialogs">
      <Row>
        <Button variant="plain" onClick={() => setOpen('edit')} data-gallery-open="edit">
          Edit guardrails
        </Button>
        <Button variant="danger" onClick={() => setOpen('withdraw')} data-gallery-open="withdraw">
          Withdraw
        </Button>
        <Button
          variant="plain"
          data-gallery-open="pending"
          onClick={() => {
            setWaiting(true);
            setOpen('pending');
          }}
        >
          A dialog that is busy
        </Button>
      </Row>
      <Note>
        Native dialog element. Escape, the close button and a click on the backdrop close it, and
        focus goes back to the button that opened it. While busy, none of the three does anything.
      </Note>

      <Dialog
        open={open === 'edit'}
        onClose={close}
        title="Edit guardrails"
        subtitle="Position #1 · TrailingRange"
        footer={
          <>
            <Button variant="plain" onClick={close}>
              Cancel
            </Button>
            <Button variant="strong" onClick={close}>
              Save changes
            </Button>
          </>
        }
      >
        <Field label="Widest range" unit="ticks" term="maxWidth" defaultValue="480" />
        <Field label="Narrowest range" unit="ticks" term="minWidth" defaultValue="240" />
        <Notice tone="neutral">Your new limits apply from the next move.</Notice>
      </Dialog>

      <Dialog
        kind="alertdialog"
        open={open === 'withdraw'}
        onClose={close}
        title="Withdraw everything?"
        subtitle="Position #1 · TrailingRange"
        initialFocus={keepRef}
        footer={
          <>
            <Button ref={keepRef} variant="plain" onClick={close}>
              Keep position
            </Button>
            <Button variant="danger-solid" onClick={close}>
              Yes, withdraw
            </Button>
          </>
        }
      >
        <KeyValueList closed>
          <KeyValue label="You receive">250.00 LUSD</KeyValue>
          <KeyValue label="and">12.5 LETH</KeyValue>
        </KeyValueList>
        <Notice tone="warning" title="This closes the position.">
          The safe button has the focus when the dialog opens.
        </Notice>
      </Dialog>

      <Dialog
        open={open === 'pending'}
        onClose={close}
        busy={waiting}
        title="Opening your position"
        footer={
          waiting ? (
            <Button variant="plain" onClick={() => setWaiting(false)}>
              Pretend the wallet answered
            </Button>
          ) : (
            <Button variant="strong" onClick={close}>
              Done
            </Button>
          )
        }
      >
        <StepList label="Transaction progress">
          <StepItem state="done">Approve LUSD</StepItem>
          <StepItem
            state={waiting ? 'active' : 'done'}
            sub={waiting ? 'Waiting for you' : undefined}
          >
            Confirm the deposit in your wallet
          </StepItem>
          <StepItem state={waiting ? 'pending' : 'done'} n={3}>
            Your position opens
          </StepItem>
        </StepList>
      </Dialog>
    </Section>
  );
}

export function ToastMatrix() {
  const toasts = useToast();
  return (
    <Section title="Toasts">
      <Row>
        <Button
          data-gallery-toast="success"
          onClick={() =>
            toasts.success('Fees claimed.', { description: 'They are in your wallet now.' })
          }
        >
          Success
        </Button>
        <Button
          onClick={() =>
            toasts.celebrate('Position opened.', {
              description: 'Your range now follows the price.',
              action: (
                <Button variant="strong" size="sm">
                  View position
                </Button>
              ),
            })
          }
        >
          Celebrate
        </Button>
        <Button onClick={() => toasts.info('A move is ready.')}>Info</Button>
        <Button
          onClick={() =>
            toasts.warning('Your wallet is on another network.', {
              description: 'Switch networks to continue.',
            })
          }
        >
          Warning
        </Button>
        <Button
          data-gallery-toast="error"
          onClick={() =>
            toasts.error('That move was not allowed.', {
              description: 'The daily move limit for this position has been reached.',
              code: 'RateLimited',
            })
          }
        >
          Error (stays until dismissed)
        </Button>
        <Button variant="quiet" onClick={() => toasts.clear()}>
          Clear all
        </Button>
      </Row>
      <Note>
        Toasts stack at the bottom right, four at most. Each is read out once: politely, or at once
        for an error. Hovering or focusing the stack pauses the timers.
      </Note>
    </Section>
  );
}

export function BrandMatrix() {
  return (
    <Section title="Logo, token pair, spinner">
      <Row className="gap-x-8">
        <Logo />
        <Logo variant="lime" />
        <Logo variant="outline" />
        <Logo size={52} wordmark={false} />
      </Row>
      <Row className="items-end gap-x-5">
        <LogoMark size={16} small title="Leash, 16px drawing" />
        <LogoMark size={24} />
        <LogoMark size={34} />
        <LogoMark size={64} variant="lime" />
        <LogoMark size={64} variant="outline" />
      </Row>
      <Row className="gap-x-8 border-line border-t pt-4">
        <span className="inline-flex items-center gap-3">
          <TokenPair symbol0="LUSD" symbol1="LETH" />
          <span className="font-display text-title-lg">LUSD / LETH</span>
        </span>
        <span className="inline-flex items-center gap-3">
          <TokenPair symbol0="USDC" symbol1="WETH" />
          <span className="font-semibold">USDC / WETH</span>
        </span>
      </Row>
      <Row className="gap-x-6 border-line border-t pt-4">
        <Spinner />
        <Spinner size={24} className="text-cobalt" />
        <Spinner size={32} strokeWidth={3} className="text-positive" />
        <span className="inline-flex items-center gap-2 text-ink-2 text-sm">
          <Spinner size={18} label="Loading the example" />
          announced
        </span>
      </Row>
    </Section>
  );
}

export function LayoutMatrix() {
  return (
    <Section title="Page header, columns, empty and loading states">
      <PageHeader
        title="Compare strategies"
        maxWidth={720}
        intro="Replay real swaps and see what each strategy would have done with the same deposit."
        aside={
          <Chip tone="positive" dot>
            Live on-chain
          </Chip>
        }
      />
      <Split className="border-line border-t pt-4">
        <SplitMain>
          <Card variant="note">SplitMain: takes the room the side leaves.</Card>
        </SplitMain>
        <SplitSide basis={340}>
          <Card variant="note">SplitSide: 340px, wraps under on a phone.</Card>
        </SplitSide>
      </Split>
      <div className="grid-fit-[280px] gap-4 border-line border-t pt-4">
        <Card>
          <EmptyState
            level={3}
            art={<SpotNoWallet />}
            title="Connect a wallet"
            actions={
              <Button variant="main" size="md">
                Connect wallet
              </Button>
            }
          >
            You can look around without one. To open a position you need a wallet.
          </EmptyState>
        </Card>
        <Card>
          <EmptyState
            level={3}
            art={<SpotNoPositions cropped />}
            title="No positions yet"
            actions={
              <>
                <Button variant="strong">Open a position</Button>
                <Button variant="plain">Compare first</Button>
              </>
            }
          >
            When you open one it shows up here.
          </EmptyState>
        </Card>
        <Card>
          <EmptyState
            level={3}
            art={<SpotOffline cropped />}
            title="Cannot reach the network"
            actions={<Button variant="outline">Try again</Button>}
          >
            Nothing is lost. Check your connection, then try again.
          </EmptyState>
        </Card>
      </div>
      <div className="grid-fit-[320px] gap-6 border-line border-t pt-4">
        <LoadingState label="Reading prices from the chain…">
          <div className="grid grid-cols-3 gap-3">
            <Skeleton shape="tile" />
            <Skeleton shape="tile" />
            <Skeleton shape="tile" />
          </div>
          <Skeleton width={70} />
          <Skeleton width={45} />
        </LoadingState>
        <LoadingState label="Loading your positions…">
          <Skeleton shape="panel" />
          <Skeleton shape="panel" />
        </LoadingState>
      </div>
    </Section>
  );
}

export function ArtMatrix() {
  return (
    <Section title="Illustrations">
      <div className="grid-fit-[320px] gap-4">
        <Card variant="hero" padding={24} className="flex flex-col gap-2">
          <HeroArt />
          <span className="text-micro text-on-ink-3">HeroArt, with its captions</span>
        </Card>
        <Card variant="hero" padding={24} className="flex flex-col gap-2">
          <HeroArt captions={false} />
          <span className="text-micro text-on-ink-3">HeroArt, brand sheet version</span>
        </Card>
      </div>
      <Sub>Spot illustrations, full and cropped</Sub>
      <div className="grid max-w-160 grid-cols-2 items-center gap-4 sm:grid-cols-3">
        <SpotNoWallet title="A handle ring with a loose line that is not attached to anything" />
        <SpotNoPositions title="An empty dashed range band with a plus sign" />
        <SpotOffline title="A line snapped in the middle" />
        <span className="text-ink-3 text-micro">SpotNoWallet has no crop</span>
        <SpotNoPositions cropped />
        <SpotOffline cropped />
      </div>
    </Section>
  );
}

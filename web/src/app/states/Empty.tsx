import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { SpotNoPositions, SpotNoWallet, SpotOffline } from '../../art';
import { buttonClass, EmptyState } from '../../ui';

export type EmptyArt = 'positions' | 'wallet' | 'offline';

export interface EmptyViewProps {
  /** One of the three spot illustrations by name, or your own node. Leave out for none. */
  art?: EmptyArt | ReactNode;
  title: ReactNode;
  /** One or two sentences that name the way out. */
  children?: ReactNode;
  /** Centred buttons or links: the main way out first. */
  actions?: ReactNode;
  /** Heading level of the title. Default 2. */
  level?: 2 | 3;
  className?: string;
}

function artOf(art: EmptyArt | ReactNode): ReactNode {
  if (art === 'positions') return <SpotNoPositions cropped />;
  if (art === 'offline') return <SpotOffline cropped />;
  if (art === 'wallet') return <SpotNoWallet />;
  return art;
}

/** The generic empty state: art, title, one line, the way out. */
export function EmptyView({ art, title, children, actions, level, className }: EmptyViewProps) {
  return (
    <EmptyState
      art={artOf(art)}
      title={title}
      actions={actions}
      level={level}
      className={className}
    >
      {children}
    </EmptyState>
  );
}

export interface NoPositionsProps {
  level?: 2 | 3;
  className?: string;
}

/** "No positions yet": nothing to show, with the two ways to start. */
export function NoPositions({ level, className }: NoPositionsProps) {
  return (
    <EmptyState
      art={<SpotNoPositions cropped />}
      title="Nothing on the leash yet"
      level={level}
      className={className}
      actions={
        <>
          <Link to="/compare" className={buttonClass({ variant: 'main', size: 'sm' })}>
            Compare strategies
          </Link>
          <Link to="/deposit" className={buttonClass({ variant: 'plain', size: 'sm' })}>
            Open a position
          </Link>
        </>
      }
    >
      See how each strategy would have done, then open your first position.
    </EmptyState>
  );
}

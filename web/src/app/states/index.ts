/**
 * Shared state views: every dead end of the app, drawn once (States.dc.html). Screens import
 * them from here: `import { NotDeployed, TxProgress } from '../app/states'`.
 * Each wired view (`ConnectPrompt`) has a pure twin (`ConnectPromptView`) driven by props.
 */
export {
  CONNECT_EXPLANATION,
  ConnectPrompt,
  type ConnectPromptProps,
  ConnectPromptView,
  type ConnectPromptViewProps,
} from './ConnectPrompt';
export {
  type EmptyArt,
  EmptyView,
  type EmptyViewProps,
  NoPositions,
  type NoPositionsProps,
} from './Empty';
export {
  ErrorNotice,
  type ErrorNoticeProps,
  TxError,
  type TxErrorProps,
} from './ErrorNotice';
export {
  LoadingView,
  type LoadingViewProps,
  SkeletonCards,
  type SkeletonCardsProps,
  SkeletonList,
  type SkeletonListProps,
  SkeletonStatRow,
  type SkeletonStatRowProps,
} from './Loading';
export {
  NetworkUnreachable,
  type NetworkUnreachableProps,
  NetworkUnreachableView,
  type NetworkUnreachableViewProps,
} from './NetworkUnreachable';
export {
  NotDeployed,
  type NotDeployedProps,
  NotDeployedView,
  type NotDeployedViewProps,
} from './NotDeployed';
export {
  ClosedBlockWait,
  type ClosedBlockWaitProps,
  TX_FINAL_DONE_LABEL,
  TX_FINAL_PENDING_LABEL,
  TxProgress,
  type TxProgressProps,
  type TxProgressRow,
  type TxProgressRowOptions,
  txBusyLabel,
  txProgressRows,
} from './TxProgress';
export { successLinkClass, TxSuccess, type TxSuccessProps } from './TxSuccess';
export { WalletReadinessNotice, type WalletReadinessNoticeProps } from './WalletReadiness';
export {
  WrongNetwork,
  type WrongNetworkProps,
  WrongNetworkView,
  type WrongNetworkViewProps,
} from './WrongNetwork';

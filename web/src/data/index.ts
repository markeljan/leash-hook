/**
 * Shared data hooks and the transaction runner. `import { useTelemetry, useTransaction } from '../data'`.
 * Reads go through the app's own client (they work with no wallet); writes go through the runner.
 */

export type { PoolTelemetryData, TelemetryObservation } from '../hooks/usePoolTelemetry';
export {
  fetchPoolTelemetry as fetchTelemetry,
  HISTORY_CAPACITY,
} from '../hooks/usePoolTelemetry';
export type { CompareInput, CompareRow, ScoredCompareRow } from './compare';
export {
  bestStrategyOf,
  candidateAddressesOf,
  effectiveWindowFor,
  fetchCompare,
  MAX_COMPARISON_STEPS,
  MIN_COMPARE_WINDOW,
  maxAbsDeltaBpsOf,
  maxSafeWindowFor,
  scoreCompareRows,
} from './compare';
export { queryKeyPrefix, queryKeys } from './keys';
export type {
  FetchPositionsInput,
  HydratedPosition,
  MovesToday,
  PokePreview,
  PositionGain,
  PositionPill,
  PositionsData,
  PreviewKind,
} from './positions';
export {
  DIRECT_SCAN_CAP,
  fetchPositions,
  hasRebalanced,
  isPositionOwner,
  movesTodayOf,
  POSITION_PILL_COUNT,
  positionGain,
  previewKindOf,
  quickPickIdsFor,
  READ_ONLY_FALLBACK_COUNT,
  scanIdsFor,
  sortPositions,
} from './positions';
export { queryClient, refreshAll } from './queryClient';
export type { StrategyFee } from './strategyFee';
export { fetchStrategyFee } from './strategyFee';
export type { AuthorFees, TokenBalances } from './tokens';
export {
  fetchAuthorFees,
  fetchTokenBalances,
  isNativeToken0,
  readErc20Allowance,
  readErc20Balance,
} from './tokens';
export type {
  ContractCall,
  Hash,
  RunTransactionOptions,
  TxInvalidation,
  TxNetwork,
  TxPhase,
  TxResult,
  TxStage,
  TxState,
  TxStep,
  TxStepContext,
  TxStepState,
  TxStepStatus,
} from './transactions';
export {
  contractCall,
  DEFAULT_SUCCESS_MESSAGE,
  forgetTransactionOutside,
  getTransactionState,
  IDLE_TX,
  isAnyTransactionRunning,
  REFRESH_WAIT_MS,
  resetAllTransactions,
  resetTransaction,
  runTransaction,
  transactionStatusText,
  txScopeOf,
  watchTransactionChannel,
} from './transactions';
export type { CompareView } from './useCompare';
export { useCompare } from './useCompare';
export { ETH_USD_QUERY_KEY, fetchEthUsd, useEthUsd } from './useEthUsd';
export type { NetworkStatus, NetworkStatusKind } from './useNetworkStatus';
export { useNetworkStatus } from './useNetworkStatus';
export { usePositions } from './usePositions';
export { useStrategyFee } from './useStrategyFee';
export { useTelemetry } from './useTelemetry';
export { useTokenPrices } from './useTokenPrices';
export type { TransactionHandle, WalletReadiness } from './useTransaction';
export {
  useIsAnyTransactionRunning,
  useTransaction,
  useWalletReadiness,
} from './useTransaction';
export { useAuthorFees, useTokenBalances } from './useWalletData';

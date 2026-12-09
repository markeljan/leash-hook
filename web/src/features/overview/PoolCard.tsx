import { Link } from '@tanstack/react-router';
import { RefreshCw } from 'lucide-react';
import { LoadingView, NetworkUnreachable, NotDeployed } from '../../app/states';
import { TOKEN_USD_SOURCE_TEXT } from '../../app/Usd';
import { refreshAll, useNetworkStatus, useTelemetry, useTokenPrices } from '../../data';
import { useNetwork } from '../../hooks/useNetwork';
import { isUnichainChain } from '../../lib/chains';
import { formatUsd, unitUsd } from '../../lib/usd';
import { useSandboxRange } from '../../state';
import { Button, buttonClass, Card, Chip, StatTile, TokenPair, Tooltip } from '../../ui';
import { PriceChart } from '../chart/PriceChart';
import { poolFeeLabel, poolStats } from './overviewModel';

/**
 * The pool, read live: its four figures and the price chart against the range being compared.
 * Works with no wallet. The figures stay on screen while they refresh and when a refresh fails.
 */
export function PoolCard() {
  const { manifest, chainId, isReady, isTestnet } = useNetwork();
  const telemetry = useTelemetry();
  const status = useNetworkStatus();
  const range = useSandboxRange();
  const prices = useTokenPrices();
  const { token0Symbol, token1Symbol, fee } = manifest.demoPool;
  const token1Usd = unitUsd(token1Symbol, prices);
  const data = telemetry.data;

  return (
    <Card padding={28} className="flex flex-col gap-6" aria-labelledby="overview-pool">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <TokenPair symbol0={token0Symbol} symbol1={token1Symbol} />
          <h2 id="overview-pool" className="font-display text-title-lg">
            {token0Symbol} / {token1Symbol} pool
          </h2>
          <Chip tone="neutral" weight="medium">
            {poolFeeLabel(fee)}
          </Chip>
          <Chip tone={status.tone} dot>
            {status.label}
          </Chip>
        </div>
        <Button
          variant="plain"
          size="sm"
          labelSize="sm"
          disabled={!isReady}
          aria-label="Refresh on-chain pool state"
          iconStart={
            <RefreshCw
              size={16}
              strokeWidth={2}
              aria-hidden="true"
              className={telemetry.isFetching ? 'animate-spin' : undefined}
            />
          }
          onClick={() => {
            void refreshAll();
          }}
        >
          Refresh
        </Button>
      </div>

      {!isReady ? (
        // No contracts on this network: the reads are off, so this is not "loading".
        <NotDeployed />
      ) : data === undefined ? (
        telemetry.isError ? (
          <NetworkUnreachable level={3} />
        ) : (
          <LoadingView label="Reading prices from the chain…" />
        )
      ) : (
        <>
          <div className="grid-fit-[150px] gap-3">
            {poolStats(data, { token0Symbol, token1Symbol }).map((stat) => (
              <StatTile
                key={stat.key}
                label={stat.label}
                value={stat.value}
                unit={stat.unit}
                sub={stat.sub}
                tone={stat.tone}
              />
            ))}
            <StatTile
              label={
                <span className="inline-flex items-center">
                  {token1Symbol} price
                  <Tooltip content={TOKEN_USD_SOURCE_TEXT} label={`${token1Symbol} price source`} />
                </span>
              }
              value={formatUsd(token1Usd)}
              sub={`${token0Symbol} = $1`}
            />
          </div>
          <PriceChart
            observations={data.observations}
            observationCount={data.observationCount}
            twapTick={data.twapTick}
            hasTwap={data.hasTwap}
            rangeLower={range.tickLower}
            rangeUpper={range.tickUpper}
            isUnichain={isUnichainChain(chainId)}
            resetKey={chainId}
            emptyAction={
              isTestnet ? (
                <Link to="/testnet" className={buttonClass({ variant: 'plain' })}>
                  Make a test swap
                </Link>
              ) : undefined
            }
          />
        </>
      )}
    </Card>
  );
}

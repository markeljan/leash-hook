import { Link } from '@tanstack/react-router';
import { EmptyView, LoadingView, NetworkUnreachable, NotDeployed } from '../../app/states';
import { useNetworkStatus, useTelemetry } from '../../data';
import { useNetwork } from '../../hooks/useNetwork';
import { explorerAddressUrl, shortAddress } from '../../lib/format';
import {
  AddressText,
  buttonClass,
  Card,
  CardHeader,
  Chip,
  KeyValue,
  KeyValueList,
  Mono,
} from '../../ui';
import { describeOverrideEffect, effectSentences } from './settingsModel';

const TITLE_ID = 'settings-effect-title';

/**
 * "In effect now": whether the app runs on the built-in deployment or on saved values, and
 * whether the node and contracts in effect answer. The old app said the first with the
 * header button ("Config" turned into a warning-toned "Overrides") and the second with the
 * header status; neither is drawn on the artboard, so this card is built from the primitives.
 */
export function InEffectCard() {
  const { chainName, baseManifest, activeOverride } = useNetwork();
  const effect = describeOverrideEffect(activeOverride, baseManifest);

  return (
    <Card padding={28} className="flex flex-col gap-4" aria-labelledby={TITLE_ID}>
      <CardHeader
        id={TITLE_ID}
        title="In effect now"
        aside={
          effect.source === 'overridden' ? (
            <Chip tone="warning" dot>
              Custom values in use
            </Chip>
          ) : (
            <Chip tone="neutral-strong">Built-in deployment</Chip>
          )
        }
      />
      <div className="flex flex-col gap-1 text-sm text-ink-2">
        {effectSentences(effect, chainName).map((sentence) => (
          <p key={sentence}>{sentence}</p>
        ))}
      </div>
      <ConnectionCheck />
    </Card>
  );
}

/**
 * Reads the pool through the node in effect: the proof that the values above work. The node
 * and the contract come from the manifest, so they are on screen whatever the node answers;
 * the status and the readings come from the chain.
 */
function ConnectionCheck() {
  const { isReady, isTestnet, manifest } = useNetwork();
  const telemetry = useTelemetry();
  const status = useNetworkStatus();

  // On this page the state's "Network settings" link would point at the page itself.
  if (!isReady) return <NotDeployed settingsLink={false} />;

  const { data } = telemetry;
  const answered = data !== undefined || telemetry.isError;
  const hookUrl = explorerAddressUrl(manifest.explorerUrl, manifest.leashHook);

  return (
    <>
      <KeyValueList closed>
        {answered ? (
          <KeyValue label="Status">
            <Chip tone={status.tone} size="sm" dot>
              {status.label}
            </Chip>
          </KeyValue>
        ) : null}
        <KeyValue label="Node" weight="medium">
          <Mono size={13} className="break-all">
            {manifest.rpcUrl}
          </Mono>
        </KeyValue>
        <KeyValue label="LeashHook" weight="medium">
          {hookUrl ? (
            // A chip link has a 44px hit area; the inline address link is 18px tall.
            <Chip
              tone="surface"
              size="sm"
              weight="medium"
              href={hookUrl}
              external
              externalHint="opens the block explorer in a new tab"
            >
              <Mono size={12}>{shortAddress(manifest.leashHook)}</Mono>
              <span className="sr-only"> LeashHook contract {manifest.leashHook}</span>
            </Chip>
          ) : (
            <AddressText address={manifest.leashHook} name="LeashHook contract" />
          )}
        </KeyValue>
        {data === undefined ? null : (
          <KeyValue label="Price readings in the pool">{data.observationCount}</KeyValue>
        )}
      </KeyValueList>

      {data === undefined ? (
        telemetry.isError ? (
          // Nothing was ever read through this node. "Use another node" is the form below.
          <NetworkUnreachable level={3} settingsLink={false} />
        ) : (
          <LoadingView shape="list" label="Asking the node…" />
        )
      ) : data.observationCount === 0 ? (
        <EmptyView
          level={3}
          title="No price history yet"
          actions={
            isTestnet ? (
              <Link to="/testnet" className={buttonClass({ variant: 'plain', size: 'sm' })}>
                Testnet tools
              </Link>
            ) : undefined
          }
        >
          The node and the contracts answered, but the pool has not recorded a price. The first swap
          starts the history.
        </EmptyView>
      ) : null}
    </>
  );
}

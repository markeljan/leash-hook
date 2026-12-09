import { useState } from 'react';
import { WrongNetwork } from '../../app/states';
import { useNetworkStatus } from '../../data';
import {
  DEPLOYMENTS,
  SUPPORTED_CHAIN_IDS,
  type SupportedChainId,
} from '../../generated/deployments';
import { useNetwork } from '../../hooks/useNetwork';
import { BrandLogo, Card, CardHeader, Chip, ChoiceCard, chainBrand, Mono, Tooltip } from '../../ui';
import { networkCardChips, networkCardDescription, networkCardTitle } from './settingsModel';

const TITLE_ID = 'settings-network-title';

/**
 * "Network": one card per supported network, the current one marked.
 *
 * Every network is listed and selectable, deployed or not: this page is the only way to
 * reach an undeployed network (to give it your own addresses). Choosing a card is the old
 * header switcher's action: it changes the app's network and asks a connected wallet on
 * another chain to follow, but only when the chosen network has contracts.
 */
export function NetworkCard() {
  const { chainId, chainNameOf, isChainDeployed, isReady, selectChain } = useNetwork();
  const status = useNetworkStatus();
  // Announced to screen readers after a choice made here (the pressed card says it visually).
  const [announcedId, setAnnouncedId] = useState<SupportedChainId | null>(null);

  function choose(id: SupportedChainId) {
    selectChain(id);
    setAnnouncedId(id);
  }

  return (
    <Card padding={28} className="flex flex-col gap-4" aria-labelledby={TITLE_ID}>
      <CardHeader
        id={TITLE_ID}
        title="Network"
        aside={
          <Tooltip
            label="About switching networks"
            content="A connected wallet switches too, when the network is live."
          />
        }
      />

      {/* biome-ignore lint/a11y/useSemanticElements: a group of toggle buttons, not form fields */}
      <div role="group" aria-labelledby={TITLE_ID} className="grid-fit-[250px] gap-3">
        {SUPPORTED_CHAIN_IDS.map((id) => {
          const selected = id === chainId;
          const deployed = isChainDeployed(id);
          const chips = networkCardChips({
            chainId: id,
            selected,
            deployed,
            offline: selected && status.kind === 'offline',
          });
          return (
            <ChoiceCard
              key={id}
              size="lg"
              spacing="roomy"
              selected={selected}
              onSelect={() => choose(id)}
              // The official Unichain mark beside the name. Local Anvil has none.
              icon={
                <BrandLogo name={chainBrand(id)} size={20} className="-mt-0.5 mr-2 align-middle" />
              }
              title={networkCardTitle(id)}
              titleAside={<Mono size={13}>{id}</Mono>}
              description={networkCardDescription(DEPLOYMENTS[id], deployed)}
              footer={
                <span className="flex flex-wrap gap-1.5">
                  {chips.map((chip) => (
                    <Chip
                      key={chip.label}
                      tone={chip.tone}
                      size="sm"
                      dot={chip.dot !== undefined}
                      dotTone={chip.dot}
                    >
                      {chip.label}
                    </Chip>
                  ))}
                </span>
              }
            />
          );
        })}
      </div>

      <p className="sr-only" role="status">
        {announcedId === chainId ? `The app now reads from ${chainNameOf(chainId)}.` : ''}
      </p>

      {/* Only where the wallet could act: a network without contracts takes no transactions. */}
      {isReady ? <WrongNetwork footnote={false} /> : null}
    </Card>
  );
}

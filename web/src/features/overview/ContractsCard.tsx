import { ExternalLink } from 'lucide-react';
import { useNetwork } from '../../hooks/useNetwork';
import { shortAddress } from '../../lib/format';
import { Card, CardHeader, Mono } from '../../ui';
import { type ContractRow, contractRows, explorerLabel, hasExplorerLinks } from './overviewModel';

const ROW_CLASS =
  'flex min-h-11 items-center justify-between gap-3 border-line border-t text-ink no-underline';

function ContractLine({ row }: { row: ContractRow }) {
  const name = <span className="font-medium">{row.label}</span>;
  if (!row.deployed) {
    return (
      <li className={ROW_CLASS}>
        {name}
        <span className="text-ink-3">Not deployed</span>
      </li>
    );
  }
  const address = (
    <>
      <Mono size={13} aria-hidden="true" className={row.href ? 'text-cobalt' : 'text-ink-2'}>
        {shortAddress(row.address)}
      </Mono>
      <span className="sr-only">{row.address}</span>
    </>
  );
  if (row.href === null) {
    return (
      <li className={ROW_CLASS}>
        {name}
        <span>{address}</span>
      </li>
    );
  }
  return (
    <li>
      <a href={row.href} target="_blank" rel="noopener noreferrer" className={ROW_CLASS}>
        {name}
        <span className="inline-flex items-center gap-1.5">
          {address}
          <ExternalLink size={13} strokeWidth={2.2} aria-hidden="true" className="text-ink-3" />
          <span className="sr-only"> (opens the block explorer in a new tab)</span>
        </span>
      </a>
    </li>
  );
}

/** The seven contracts of the app's network, each linked to its explorer page. */
export function ContractsCard() {
  const { manifest, chainId, chainName } = useNetwork();
  const rows = contractRows(manifest);
  const linked = hasExplorerLinks(rows);

  return (
    <Card className="flex flex-col gap-3.5" aria-labelledby="overview-contracts">
      <CardHeader
        id="overview-contracts"
        size="sm"
        title={linked ? 'Verified contracts' : 'Contracts'}
        description={
          linked ? `Source on ${explorerLabel(chainId)}` : `No block explorer on ${chainName}.`
        }
      />
      <ul className="flex flex-col text-sm">
        {rows.map((row) => (
          <ContractLine key={row.key} row={row} />
        ))}
      </ul>
    </Card>
  );
}

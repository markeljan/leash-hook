import { useState } from 'react';
import {
  AddressText,
  Button,
  DataTable,
  Figure,
  KeyValue,
  KeyValueList,
  Mono,
  Notice,
  RangeTrack,
  StatTile,
  StatusDot,
  StepBadge,
  StepItem,
  StepList,
  Trend,
} from '..';
import { Note, Row, SAMPLE_ADDRESS, SAMPLE_HASH, Section, Sub } from './parts';

export function FigureMatrix() {
  return (
    <Section title="Figures, trends and tiles">
      <Row className="items-baseline gap-x-8">
        <Figure value="1,234.5" unit="LETH" />
        <Figure value="+1.23%" tone="positive" trend="up" />
        <Figure value="−4.56%" tone="negative" trend="down" />
        <Figure value="0.00%" tone="muted" trend="flat" />
        <Figure value="42" unit="/ 100" size="md" />
        <Figure value="1.0040" size="md" tone="cobalt" />
      </Row>
      <Row className="gap-x-6">
        <Trend direction="up">+1.23% vs doing nothing</Trend>
        <Trend direction="down">−4.56% vs doing nothing</Trend>
        <Trend direction="flat">0.00%, same as doing nothing</Trend>
        <Trend direction="up" size="sm">
          +12.0 bps
        </Trend>
        <Trend direction="down" size="sm">
          −34.0 bps
        </Trend>
        <Trend direction="flat" size="sm" icon={false}>
          No change
        </Trend>
      </Row>
      <div className="grid-fit-[200px] gap-3">
        <StatTile size="md" label="Fees earned" value="0.1234" unit="LETH" sub="since opening" />
        <StatTile
          size="md"
          label="vs doing nothing"
          value="+1.23%"
          tone="positive"
          trend="up"
          sub={
            <Trend direction="up" size="sm">
              +123.0 bps
            </Trend>
          }
        />
        <StatTile density="compact" size="md" label="LUSD balance" value="1,000.00" />
        <StatTile density="compact" size="md" label="LETH balance" value="12.5" />
      </div>
      <StatTile
        size="md"
        label="Author fee waiting"
        value="0.0123"
        unit="LETH"
        action={
          <Button variant="strong" size="sm">
            Claim LETH
          </Button>
        }
      />
      <Row className="gap-x-5 text-caption text-ink-2">
        <span className="inline-flex items-center gap-2">
          <StatusDot /> positive
        </span>
        <span className="inline-flex items-center gap-2">
          <StatusDot tone="warning" /> warning
        </span>
        <span className="inline-flex items-center gap-2">
          <StatusDot tone="negative" /> negative
        </span>
        <span className="inline-flex items-center gap-2">
          <StatusDot tone="lime" className="outline outline-ink" /> lime
        </span>
        <span className="inline-flex items-center gap-2">
          <StatusDot tone="neutral" size={7} /> neutral, 7px
        </span>
        <Mono size={13}>Mono 13</Mono>
        <Mono size={12}>Mono 12</Mono>
      </Row>
    </Section>
  );
}

export function RangeTrackMatrix() {
  return (
    <Section title="Range track, every case">
      <div className="grid-fit-[420px] gap-x-8 gap-y-6">
        <div className="flex flex-col gap-2">
          <Sub>Range and price, tick labels at both ends</Sub>
          <RangeTrack
            describe="Your range runs from tick −200 to +200. The price is at tick +60, inside the range."
            range={{ lower: -200, upper: 200 }}
            price={60}
            priceLabel="Price now +60"
            labels={[
              { text: '−200', at: -200, tone: 'body' },
              { text: '+200', at: 200, align: 'end', tone: 'body' },
            ]}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Sub>Benchmark, range and a proposed move, labels above and below</Sub>
          <RangeTrack
            describe="Your range runs from tick 0 to +300 and the benchmark from −100 to +200. A move to +150 to +450 is ready. The price is at tick +320."
            range={{ lower: 0, upper: 300 }}
            benchmark={{ lower: -100, upper: 200 }}
            proposed={{ lower: 150, upper: 450 }}
            price={320}
            priceLabel="Price +320"
            labels={[
              { text: 'Proposed +150 to +450', at: 150, row: 'top', tone: 'cobalt', strong: true },
              { text: 'Now 0 to +300', at: 0, tone: 'body' },
              { text: 'Benchmark', at: -100, align: 'end', tone: 'muted' },
            ]}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Sub>A proposed move that your rules block</Sub>
          <RangeTrack
            describe="Your range runs from tick 0 to +300. A move to +400 to +900 is blocked by your rules. The price is at tick +380."
            range={{ lower: 0, upper: 300 }}
            proposed={{ lower: 400, upper: 900, blocked: true }}
            price={380}
            priceLabel="Price +380"
            labels={[
              {
                text: 'Blocked: wider than you allow',
                at: 400,
                row: 'top',
                tone: 'warning',
                strong: true,
              },
              { text: 'Now 0 to +300', at: 0, tone: 'body' },
            ]}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Sub>Price outside the range, still on the scale</Sub>
          <RangeTrack
            describe="Your range runs from tick 0 to +200. The price is at tick +320, above the range."
            range={{ lower: 0, upper: 200 }}
            price={320}
            priceLabel="Price +320, out of range"
            labels={[
              { text: '0', at: 0, tone: 'body' },
              { text: '+200', at: 200, align: 'end', tone: 'body' },
            ]}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Sub>Price far above: an arrow at the right edge</Sub>
          <RangeTrack
            describe="Your range runs from tick 0 to +100. The price is at tick +5000, far above the range."
            range={{ lower: 0, upper: 100 }}
            price={5000}
            priceLabel="Price +5000"
            labels={[
              { text: '0', at: 0, tone: 'body' },
              { text: '+100', at: 100, tone: 'body' },
            ]}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Sub>Price far below: an arrow at the left edge</Sub>
          <RangeTrack
            describe="Your range runs from tick 0 to +100. The price is at tick −5000, far below the range."
            range={{ lower: 0, upper: 100 }}
            price={-5000}
            priceLabel="Price −5000"
            labels={[
              { text: '0', at: 0, align: 'end', tone: 'body' },
              { text: '+100', at: 100, tone: 'body' },
            ]}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Sub>Labels that would collide: they flip, move aside or drop out</Sub>
          <RangeTrack
            describe="A narrow range from tick −20 to +20 on a scale from −500 to +500. The price is at tick +10."
            domain={{ min: -500, max: 500 }}
            range={{ lower: -20, upper: 20 }}
            benchmark={{ lower: -60, upper: 40 }}
            price={10}
            priceLabel="Price now +10"
            labels={[
              { text: 'Lower −20', at: -20, align: 'end', tone: 'body' },
              { text: 'Upper +20', at: 20, tone: 'body' },
              { text: 'Benchmark −60 to +40', at: -60, tone: 'muted' },
              { text: 'A fourth label with nowhere to go', at: 0, align: 'center', tone: 'muted' },
            ]}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Sub>A range of zero width keeps a visible band, and no price</Sub>
          <RangeTrack
            describe="A range that starts and ends at tick +50. No price is known."
            range={{ lower: 50, upper: 50 }}
            labels={[{ text: '+50', at: 50, align: 'center', tone: 'body' }]}
          />
        </div>
      </div>
      <Note>
        Every track has one sentence as its accessible name. Labels are measured after the fonts
        load and never overlap; one that has no room is hidden, not drawn over another.
      </Note>
    </Section>
  );
}

export function NoticeMatrix() {
  const [dismissed, setDismissed] = useState(false);
  return (
    <Section title="Notices, every tone">
      <div className="grid-fit-[360px] gap-3">
        <Notice tone="info" title="A move is ready.">
          Anyone can trigger it. It costs them gas, not you.
        </Notice>
        {dismissed ? (
          <Button variant="plain" onClick={() => setDismissed(false)}>
            Bring the dismissed notice back
          </Button>
        ) : (
          <Notice
            tone="success"
            announce="off"
            title="Fees claimed."
            onDismiss={() => setDismissed(true)}
          >
            They are in your wallet now. This one can be dismissed.
          </Notice>
        )}
        <Notice
          tone="success-strong"
          announce="off"
          title="Position opened."
          actions={
            <>
              <Button variant="strong" size="sm">
                View position
              </Button>
              <Button variant="outline" size="sm">
                Open another
              </Button>
            </>
          }
        >
          Your range now follows the price inside your limits.
        </Notice>
        <Notice tone="warning" icon={false} title="Not live yet.">
          A warning without its icon, for a quiet aside.
        </Notice>
        <Notice
          tone="error"
          announce="off"
          title="That move was not allowed."
          code="GuardrailViolated"
          codePlacement="below"
          actions={
            <Button variant="plain" size="sm">
              Try again
            </Button>
          }
        >
          The new range would be wider than you allow.
        </Notice>
        <Notice tone="warning" title="Your wallet is on another network." code="ChainMismatch">
          Switch networks to continue.
        </Notice>
        <Notice tone="neutral">
          <KeyValueList variant="plain">
            <KeyValue label="Neutral callout">no icon</KeyValue>
            <KeyValue label="Holds a plain list" weight="medium">
              like this one
            </KeyValue>
          </KeyValueList>
        </Notice>
        <Notice tone="note" title="How the fee works.">
          A sunken footnote panel with an info icon, for the small print under a page.
        </Notice>
      </div>
    </Section>
  );
}

export function StepMatrix() {
  return (
    <Section title="Steps">
      <Row className="gap-x-5">
        {(['step', 'todo', 'final', 'done', 'active', 'pending'] as const).map((state) => (
          <span key={state} className="inline-flex items-center gap-2 text-caption text-ink-2">
            <StepBadge n={2} state={state} />
            {state}
          </span>
        ))}
      </Row>
      <Row className="gap-x-5">
        {([24, 26, 28, 32] as const).map((size) => (
          <span key={size} className="inline-flex items-center gap-2 text-caption text-ink-2">
            <StepBadge n={3} size={size} />
            {size}px
          </span>
        ))}
      </Row>
      <div className="grid-fit-[280px] gap-6 border-line border-t pt-4">
        <div className="flex flex-col gap-2">
          <Sub>Transaction progress</Sub>
          <StepList label="Transaction progress">
            <StepItem state="done">Approve LUSD</StepItem>
            <StepItem state="active" sub="Waiting for you">
              Confirm the deposit in your wallet
            </StepItem>
            <StepItem state="pending" n={3}>
              Your position opens
            </StepItem>
          </StepList>
        </div>
        <div className="flex flex-col gap-2">
          <Sub>What happens next</Sub>
          <StepList gap={8} label="What happens next">
            <StepItem n={1}>Approve both tokens</StepItem>
            <StepItem n={2}>Deposit</StepItem>
            <StepItem state="final" n={3}>
              Your range starts following the price
            </StepItem>
          </StepList>
        </div>
      </div>
    </Section>
  );
}

export function ListMatrix() {
  return (
    <Section title="Addresses, lists and tables">
      <Row id="addresses" className="gap-x-6">
        <AddressText address={SAMPLE_ADDRESS} />
        <AddressText address={SAMPLE_ADDRESS} copy name="example address" />
        <AddressText address={SAMPLE_ADDRESS} href="#addresses" prefix="Contract" />
        <AddressText address={SAMPLE_ADDRESS} size={12} className="text-ink-3" />
      </Row>
      <AddressText address={SAMPLE_HASH} short={false} size={12} />
      <div className="grid-fit-[300px] gap-x-8 gap-y-5 border-line border-t pt-4">
        <div className="flex flex-col gap-2">
          <Sub>Ruled, closed, with a total</Sub>
          <KeyValueList closed>
            <KeyValue label="Strategy">TrailingRange</KeyValue>
            <KeyValue label="Range" sub="about ±2% around the price">
              −200 to +200
            </KeyValue>
            <KeyValue label="Change" tone="positive">
              +1.23%
            </KeyValue>
            <KeyValue label="Cost" tone="negative">
              −0.45%
            </KeyValue>
            <KeyValue label="You receive" total>
              12.5 LETH
            </KeyValue>
          </KeyValueList>
        </div>
        <div className="flex flex-col gap-2">
          <Sub>Ruled, compact, medium weight</Sub>
          <KeyValueList density="compact">
            <KeyValue label="Moves" weight="medium">
              12
            </KeyValue>
            <KeyValue label="Time in range" weight="medium">
              87%
            </KeyValue>
            <KeyValue label="Fee paid" weight="medium">
              0.01 LETH
            </KeyValue>
          </KeyValueList>
        </div>
      </div>
      <Sub>Table, default density (scrolls inside its own box when narrow)</Sub>
      <DataTable
        caption="Strategy comparison, example numbers"
        minWidth="wide"
        columns={[
          { key: 'strategy', header: 'Strategy' },
          { key: 'result', header: 'vs doing nothing', align: 'end' },
          { key: 'moves', header: 'Moves', align: 'end' },
          { key: 'fee', header: 'Fee paid', align: 'end' },
        ]}
        rows={[
          {
            key: 'trailing',
            cells: [
              'TrailingRange',
              <Trend key="result" direction="up" size="sm">
                +1.23%
              </Trend>,
              '12',
              '0.01 LETH',
            ],
          },
          {
            key: 'volatility',
            cells: [
              'VolatilityWidth',
              <Trend key="result" direction="down" size="sm">
                −0.45%
              </Trend>,
              '7',
              '0.00 LETH',
            ],
          },
          {
            key: 'nothing',
            cells: [
              'Doing nothing',
              <Trend key="result" direction="flat" size="sm">
                0.00%
              </Trend>,
              '0',
              '0.00 LETH',
            ],
          },
        ]}
      />
      <Sub>Table, compact density, no row header</Sub>
      <DataTable
        caption="Raw numbers, example values"
        density="compact"
        rowHeader={false}
        columns={[
          { key: 'name', header: 'Field' },
          { key: 'value', header: 'Value', align: 'end' },
        ]}
        rows={[
          { key: 'tick', cells: [<Mono key="name">currentTick</Mono>, '40'] },
          { key: 'lower', cells: [<Mono key="name">tickLower</Mono>, '−200'] },
          { key: 'upper', cells: [<Mono key="name">tickUpper</Mono>, '200'] },
        ]}
      />
    </Section>
  );
}

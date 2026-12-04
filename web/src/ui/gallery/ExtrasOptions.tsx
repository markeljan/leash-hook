import { Copy, ExternalLink, X } from 'lucide-react';
import {
  Button,
  Card,
  CardHeader,
  Chip,
  ChoiceCard,
  Field,
  Mono,
  Notice,
  RangeTrack,
  Skeleton,
  StatTile,
  StepBadge,
  StepItem,
  StepList,
} from '..';
import { Note, Row, Section, Sub } from './parts';

/**
 * Options added after the six screens were built. Each specimen has an id so that a script can
 * measure it; the numbers in the notes are the artboard values the option reproduces.
 */
export function OptionsMatrix() {
  return (
    <>
      <RangeTrackOptions />
      <StepOptions />
      <NoticeOptions />
      <ButtonOptions />
      <FieldOptions />
      <SmallOptions />
      <StatOptions />
      <ChipOptions />
      <ChoiceOptions />
      <CardHeaderOptions />
    </>
  );
}

function RangeTrackOptions() {
  return (
    <Section title="Range track: covered benchmark, inset">
      <div className="grid-fit-[420px] gap-x-10 gap-y-6">
        <div className="flex min-w-0 flex-col gap-2">
          <Sub>Benchmark inside the live range: its outline is drawn on top</Sub>
          <div id="opt-track-covered">
            <RangeTrack
              describe="The benchmark range, ticks −120 to +120, lies inside your range, ticks −180 to +300. The price is at tick +36."
              range={{ lower: -180, upper: 300 }}
              benchmark={{ lower: -120, upper: 120 }}
              price={36}
              priceLabel="Price +36"
              labels={[
                { text: 'Benchmark', at: -120, row: 'top', tone: 'muted' },
                { text: 'Your range now', at: 300, row: 'top', align: 'end', strong: true },
                { text: '−180', at: -180, tone: 'body' },
                { text: '+300', at: 300, align: 'end', tone: 'body' },
              ]}
            />
          </div>
          <Note>Before, the lime band hid the dashed band and only its label showed.</Note>
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <Sub>Benchmark and range on the same ticks</Sub>
          <div id="opt-track-same">
            <RangeTrack
              describe="The benchmark range and your range are both ticks −120 to +120. The price is at tick +30."
              range={{ lower: -120, upper: 120 }}
              benchmark={{ lower: -120, upper: 120 }}
              price={30}
              labels={[
                { text: '−120', at: -120, tone: 'body' },
                { text: '+120', at: 120, align: 'end', tone: 'body' },
              ]}
            />
          </div>
          <Note>The dashes sit 3px inside the band, clear of its ink edge.</Note>
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <Sub>Benchmark sticking out: under the range, as on the artboards</Sub>
          <div id="opt-track-partial">
            <RangeTrack
              describe="The benchmark range is ticks −120 to +120. Your range has moved to ticks +60 to +300."
              range={{ lower: 60, upper: 300 }}
              benchmark={{ lower: -120, upper: 120 }}
              labels={[
                { text: '−120', at: -120, tone: 'muted' },
                { text: '+300', at: 300, align: 'end', tone: 'body' },
              ]}
            />
          </div>
          <Note>Unchanged.</Note>
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <Sub>inset: 64px box, marker at 6, rail at 20, labels at 46</Sub>
          <div id="opt-track-inset">
            <RangeTrack
              inset
              describe="Your range covers ticks −120 to +120. The price, tick +36, is inside it."
              range={{ lower: -120, upper: 120 }}
              price={36}
              priceLabel="Price now +36"
              labels={[
                { text: '−120', at: -120, tone: 'body' },
                { text: '+120', at: 120, align: 'end', tone: 'body' },
              ]}
            />
          </div>
          <Note>Open a position. Without it: 60px, marker flush with the top.</Note>
        </div>
      </div>
    </Section>
  );
}

function StepOptions() {
  return (
    <Section title="Steps: the step that did not go through">
      <div className="grid-fit-[300px] gap-x-10 gap-y-6">
        <div className="flex min-w-0 flex-col gap-2">
          <Sub>state="failed": cross, words and the "Failed" prefix</Sub>
          <div id="opt-step-failed">
            <StepList label="Transaction progress, a step failed">
              <StepItem state="done">Approve the first token</StepItem>
              <StepItem state="failed">Confirm the deposit in your wallet</StepItem>
              <StepItem state="pending" n={3}>
                Your position opens
              </StepItem>
            </StepList>
          </div>
          <Note>"Did not go through" is the default second line.</Note>
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <Sub>Other words, or none (sub={'{null}'})</Sub>
          <div id="opt-step-failed-words">
            <StepList label="Transaction progress, other words">
              <StepItem state="failed" sub="You cancelled in your wallet">
                Confirm the deposit in your wallet
              </StepItem>
              <StepItem state="failed" sub={null}>
                Confirm the deposit in your wallet
              </StepItem>
            </StepList>
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <Sub>The badge alone, 24 to 32px</Sub>
          <Row id="opt-step-badges">
            <StepBadge state="failed" size={24} />
            <StepBadge state="failed" size={26} />
            <StepBadge state="failed" />
            <StepBadge state="failed" size={32} />
          </Row>
        </div>
      </div>
    </Section>
  );
}

function NoticeOptions() {
  const action = (
    <Button variant="strong" size="sm">
      Switch network
    </Button>
  );
  return (
    <Section title="Notice: padding, footnote line">
      <div className="grid-fit-[420px] gap-x-10 gap-y-6">
        <div className="flex min-w-0 flex-col gap-2">
          <Sub>warning, default: 14px by 16px</Sub>
          <div id="opt-notice-warning">
            <Notice tone="warning" title="Your wallet is on another network." actions={action}>
              Switch to continue.
            </Notice>
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <Sub>warning, padding="roomy": 16px all round</Sub>
          <div id="opt-notice-warning-roomy">
            <Notice
              tone="warning"
              padding="roomy"
              title="Your wallet is on another network."
              actions={action}
            >
              Switch to continue.
            </Notice>
          </div>
          <Note>The States board draws its two warnings with a button this way.</Note>
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <Sub>neutral, default: 12px by 14px</Sub>
          <div id="opt-notice-neutral">
            <Notice tone="neutral">
              Pushing the price up spends one token and buys the other.
            </Notice>
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <Sub>neutral, padding="roomy": 14px by 16px</Sub>
          <div id="opt-notice-neutral-roomy">
            <Notice tone="neutral" padding="roomy">
              Pushing the price up spends one token and buys the other.
            </Notice>
          </div>
          <Note>The Testnet tools callout.</Note>
        </div>
        <div className="flex min-w-0 flex-col gap-2 [grid-column:1/-1]">
          <Sub>note: 14px text on a 21px line</Sub>
          <div id="opt-notice-note">
            <Notice tone="note" announce="off">
              "Did nothing" is your starting range left untouched. The replay runs on-chain with the
              same rules the live hook enforces, so what you see here is what a real position would
              have been allowed to do. Past results do not predict future ones.
            </Notice>
          </div>
        </div>
      </div>
    </Section>
  );
}

function ButtonOptions() {
  return (
    <Section title="Button: align, padding">
      <div className="grid-fit-[300px] gap-x-10 gap-y-6">
        <div className="flex min-w-0 flex-col gap-2">
          <Sub>align="start": rows of a menu</Sub>
          <div
            id="opt-button-start"
            role="menu"
            aria-label="Menu rows"
            className="flex w-60 flex-col rounded-tile border border-line p-2"
          >
            <Button
              variant="ghost"
              size="sm"
              labelSize="sm"
              fullWidth
              align="start"
              role="menuitem"
              iconStart={<Copy size={16} strokeWidth={2.2} aria-hidden="true" />}
            >
              Copy address
            </Button>
            <Button
              variant="ghost"
              size="sm"
              labelSize="sm"
              fullWidth
              align="start"
              role="menuitem"
              href="#opt-button-start"
              iconStart={<ExternalLink size={16} strokeWidth={2.2} aria-hidden="true" />}
            >
              View on explorer
            </Button>
            <Button
              variant="ghost"
              size="sm"
              labelSize="sm"
              fullWidth
              align="start"
              role="menuitem"
              iconStart={<X size={16} strokeWidth={2.2} aria-hidden="true" />}
            >
              Disconnect
            </Button>
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <Sub>Full width, default (centre) and start</Sub>
          <div className="flex w-60 flex-col gap-2">
            <Button id="opt-button-center" fullWidth>
              Edit guardrails
            </Button>
            <Button id="opt-button-start-plain" fullWidth align="start">
              Edit guardrails
            </Button>
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <Sub>padding: default 20 / 16, "roomy" 22 / 18</Sub>
          <Row>
            <Button id="opt-button-strong" variant="strong">
              Save for this browser
            </Button>
            <Button id="opt-button-strong-roomy" variant="strong" padding="roomy">
              Save for this browser
            </Button>
          </Row>
          <Row>
            <Button id="opt-button-plain">Cancel</Button>
            <Button id="opt-button-plain-roomy" padding="roomy">
              Cancel
            </Button>
            <Button id="opt-button-danger-roomy" variant="danger-solid" padding="roomy">
              Yes, withdraw
            </Button>
          </Row>
          <Note>Network settings and the dialogs board draw the second of each pair.</Note>
        </div>
      </div>
    </Section>
  );
}

function FieldOptions() {
  return (
    <Section title="Field: invalid, announced error, prefix">
      <div className="grid-fit-[300px] gap-x-10 gap-y-6">
        <div className="flex min-w-0 flex-col gap-2">
          <Sub>invalid: two fields, one message</Sub>
          <div id="opt-field-invalid" className="flex flex-col gap-2">
            <div className="grid grid-cols-2 gap-3">
              <Field
                label="Lower tick"
                labelTone="quiet"
                defaultValue="120"
                inputMode="numeric"
                helper="Price 1.0121"
                helperSize="caption"
                invalid
                aria-describedby="opt-field-pair-error"
              />
              <Field
                label="Upper tick"
                labelTone="quiet"
                defaultValue="-120"
                inputMode="numeric"
                helper="Price 0.9881"
                helperSize="caption"
                invalid
                aria-describedby="opt-field-pair-error"
              />
            </div>
            <span id="opt-field-pair-error" className="font-medium text-micro text-negative">
              The lower tick must be below the upper tick.
            </span>
          </div>
          <Note>Red edge and aria-invalid; each helper stays.</Note>
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <Sub>announceError: the message is an alert</Sub>
          <div id="opt-field-announce">
            <Field
              label="Position number"
              defaultValue="abc"
              error="Enter a whole number, for example 3."
              announceError
            />
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <Sub>prefix: the input begins at the sign, its text 4px later</Sub>
          <div id="opt-field-prefix">
            <Field
              label="Stay near the average price"
              prefix="±"
              unit="ticks"
              term="maxTwapDeviation"
              defaultValue="400"
              inputMode="numeric"
            />
          </div>
          <Note>The 4px are the input's own left padding, as drawn.</Note>
        </div>
      </div>
    </Section>
  );
}

function SmallOptions() {
  return (
    <Section title="Skeleton height, Mono attributes">
      <div className="grid-fit-[300px] gap-x-10 gap-y-6">
        <div className="flex min-w-0 flex-col gap-2">
          <Sub>shape="panel": 96px, and with className="h-16": 64px</Sub>
          <div id="opt-skeleton-panel">
            <Skeleton shape="panel" />
          </div>
          <div id="opt-skeleton-h16">
            <Skeleton shape="panel" className="h-16" />
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <Sub>Mono passes span attributes through</Sub>
          <p id="opt-mono" className="text-sm">
            The contract calls this{' '}
            <Mono size={13} title="The largest allowed distance from the average price">
              maxTwapDeviation
            </Mono>
            . Hidden from assistive tech:{' '}
            <Mono size={13} aria-hidden="true" data-m="hidden">
              poke()
            </Mono>
          </p>
        </div>
      </div>
    </Section>
  );
}

function StatOptions() {
  return (
    <Section title="Stat tile: unit line, compact, one-line sub">
      <div className="flex flex-col gap-6">
        <div className="flex min-w-0 flex-col gap-2">
          <Sub>lg: 110px, and 115px when the figure has a unit (Overview)</Sub>
          <div className="flex flex-wrap items-start gap-3">
            <div id="opt-stat-lg" className="w-49">
              <StatTile label="Average price" value="1.0000" sub="tick 0" />
            </div>
            <div id="opt-stat-lg-unit" className="w-49">
              <StatTile label="History recorded" value="8" unit="/ 512" sub="closed-block prices" />
            </div>
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <Sub>md: 82px by default, 80px with density="compact" (Testnet tools)</Sub>
          <div className="flex flex-wrap items-start gap-3">
            <div id="opt-stat-md" className="w-38">
              <StatTile size="md" label="Your balance" value="250.00" />
            </div>
            <div id="opt-stat-compact" className="w-38">
              <StatTile size="md" density="compact" label="Your balance" value="250.00" />
            </div>
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <Sub>subNoWrap in a 195px tile: one line instead of two</Sub>
          <div className="flex flex-wrap items-start gap-3">
            <div id="opt-stat-wrap" className="w-49">
              <StatTile label="On autopilot" value="12" sub="positions in the auto queue" />
            </div>
            <div id="opt-stat-nowrap" className="w-49">
              <StatTile
                label="On autopilot"
                value="12"
                sub="positions in the auto queue"
                subNoWrap
              />
            </div>
            <div id="opt-stat-nowrap-long" className="w-49">
              <StatTile
                label="On autopilot"
                value="12"
                sub="positions waiting in the automatic queue today"
                subNoWrap
              />
            </div>
          </div>
          <Note>Anything longer than the tile ends in an ellipsis.</Note>
        </div>
      </div>
    </Section>
  );
}

function ChipOptions() {
  return (
    <Section title="Chip: 30px size, new-tab hint">
      <div className="grid-fit-[300px] gap-x-10 gap-y-6">
        <div className="flex min-w-0 flex-col gap-2">
          <Sub>md 28, lg-tight 30, lg 32</Sub>
          <Row>
            <span id="opt-chip-md" className="inline-flex">
              <Chip tone="neutral">Price now</Chip>
            </span>
            <span id="opt-chip-lg-tight" className="inline-flex">
              <Chip tone="neutral" size="lg-tight" weight="normal">
                Price now
              </Chip>
            </span>
            <span id="opt-chip-lg" className="inline-flex">
              <Chip tone="neutral" size="lg">
                Price now
              </Chip>
            </span>
          </Row>
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <Sub>external: says "(opens in a new tab)" to assistive tech</Sub>
          <Row id="opt-chip-external">
            <Chip tone="surface" href="#opt-chip-external" external>
              Strategy contract
            </Chip>
            <Chip
              tone="surface"
              href="#opt-chip-external"
              external
              externalHint="opens the block explorer in a new tab"
            >
              Owner
            </Chip>
          </Row>
        </div>
      </div>
    </Section>
  );
}

function ChoiceOptions() {
  const footer = (
    <Chip tone="warning" size="sm" dot>
      Not deployed yet
    </Chip>
  );
  const description = 'A network for trying things out, with a pool that is already seeded.';
  return (
    <Section title="Choice card: spacing, name, reason">
      <div className="flex flex-col gap-6">
        <div className="flex min-w-0 flex-col gap-2">
          <Sub>lg at 290px: default 136px, spacing="roomy" 138px (Network settings)</Sub>
          <div className="flex flex-wrap items-start gap-3">
            <div id="opt-choice-default" className="w-72.5">
              <ChoiceCard
                title="Network one"
                titleAside={<Mono size={12}>1001</Mono>}
                description={description}
                footer={footer}
              />
            </div>
            <div id="opt-choice-roomy" className="w-72.5">
              <ChoiceCard
                spacing="roomy"
                title="Network one"
                titleAside={<Mono size={12}>1001</Mono>}
                description={description}
                footer={footer}
              />
            </div>
            <div id="opt-choice-roomy-selected" className="w-72.5">
              <ChoiceCard
                spacing="roomy"
                selected
                title="Network two"
                description={description}
                footer={footer}
              />
            </div>
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <Sub>ariaLabel names the card; disabledReason disables it and says why</Sub>
          <div id="opt-choice-reason" className="grid w-80 grid-cols-3 gap-2">
            <ChoiceCard
              size="tile"
              title="−60"
              description="0.9940"
              ariaLabel="Move the price down to tick −60"
            />
            <ChoiceCard
              size="tile"
              title="0"
              description="1.0000"
              disabledReason="Price now"
              ariaLabel="Tick 0"
            />
            <ChoiceCard
              size="tile"
              title="+60"
              description="1.0060"
              ariaLabel="Move the price up to tick +60"
            />
          </div>
        </div>
      </div>
    </Section>
  );
}

function CardHeaderOptions() {
  const description =
    'These values replace the built-in ones for this browser only. They are checked before they are saved, and you can go back to the built-in values at any time with one press.';
  const aside = (
    <Chip tone="positive" dot>
      Live on-chain
    </Chip>
  );
  return (
    <Section title="Card header: description width, aside at the top">
      <div className="flex flex-col gap-4">
        <Sub>Default: the description takes the row and the aside wraps under it</Sub>
        <Card id="opt-cardheader-default">
          <CardHeader title="Custom values" description={description} aside={aside} />
        </Card>
        <Sub>maxWidth={'{600}'} and asideAlign="start"</Sub>
        <Card id="opt-cardheader-limited">
          <CardHeader
            title="Custom values"
            description={description}
            aside={aside}
            maxWidth={600}
            asideAlign="start"
          />
        </Card>
      </div>
    </Section>
  );
}

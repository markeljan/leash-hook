import { ArrowDownRight, ArrowRight, ArrowUpRight, Plus, RefreshCw, X } from 'lucide-react';
import { useState } from 'react';
import {
  Button,
  type ButtonVariant,
  Card,
  CardHeader,
  Chip,
  type ChipTone,
  ChoiceCard,
  ChoiceGroup,
  Field,
  IconButton,
  Mono,
  navPillClass,
  SegmentedPills,
  Slider,
  StepBadge,
  Switch,
  TokenPair,
} from '..';
import { Note, Row, SAMPLE_ADDRESS, Section, Sub } from './parts';

const LIGHT_VARIANTS: readonly ButtonVariant[] = [
  'main',
  'strong',
  'outline',
  'plain',
  'quiet',
  'soft',
  'ghost',
  'danger',
  'danger-solid',
];

const CHIP_TONES: readonly ChipTone[] = [
  'lime',
  'lime-flat',
  'info',
  'outline',
  'neutral',
  'neutral-strong',
  'positive',
  'warning',
  'negative',
  'ink',
  'rule',
  'surface',
];

export function ButtonMatrix() {
  return (
    <Section title="Buttons, every variant and state">
      <div className="flex flex-col gap-4">
        {LIGHT_VARIANTS.map((variant) => (
          <div key={variant} className="flex flex-col gap-2 border-line border-b pb-4">
            <Mono size={12} className="text-ink-3">{`variant="${variant}"`}</Mono>
            <Row>
              <Button variant={variant} size="sm">
                Small
              </Button>
              <Button variant={variant} size="md">
                Medium
              </Button>
              <Button variant={variant} size="lg">
                Large
              </Button>
              <Button variant={variant} disabled>
                Disabled
              </Button>
              <Button variant={variant} disabledReason="Says why">
                Label
              </Button>
              <Button variant={variant} busy busyLabel="Working">
                Label
              </Button>
              <Button variant={variant} href="#buttons-links">
                A link
              </Button>
            </Row>
          </div>
        ))}
      </div>
      <Sub>On ink (hero, testnet strip): lime focus ring</Sub>
      <Card variant="hero" padding={24} className="flex flex-col gap-3">
        <Row>
          <Button variant="on-ink">See how it works</Button>
          <Button variant="on-ink-outline">Compare strategies</Button>
          <Button variant="on-ink" size="md">
            Medium
          </Button>
          <Button variant="on-ink-outline" size="sm">
            Small
          </Button>
          <Button variant="on-ink" busy busyLabel="Working">
            Label
          </Button>
          <Button variant="on-ink" disabled>
            Disabled
          </Button>
          <Chip tone="on-ink">Chip on ink</Chip>
        </Row>
        <span className="text-micro text-on-ink-3">
          Tab into this panel: the ring is lime here and cobalt everywhere else.
        </span>
      </Card>
      <Sub>Icons, small labels, icon buttons, full width</Sub>
      <Row id="buttons-links">
        <Button
          variant="plain"
          labelSize="sm"
          iconStart={<RefreshCw size={16} strokeWidth={2.2} aria-hidden="true" />}
        >
          Refresh
        </Button>
        <Button
          variant="strong"
          iconEnd={<ArrowRight size={18} strokeWidth={2.4} aria-hidden="true" />}
        >
          Continue
        </Button>
        <Button variant="soft" iconStart={<Plus size={16} strokeWidth={2.4} aria-hidden="true" />}>
          Pin to compare
        </Button>
        <IconButton label="Close (ground tone)">
          <X size={18} strokeWidth={2.2} aria-hidden="true" />
        </IconButton>
        <IconButton label="Close (plain tone)" tone="plain">
          <X size={18} strokeWidth={2.2} aria-hidden="true" />
        </IconButton>
      </Row>
      <div className="flex max-w-90 flex-col gap-3 pb-1">
        <Button variant="main" fullWidth>
          Full width main
        </Button>
        <Button variant="strong" fullWidth>
          Full width strong
        </Button>
      </div>
    </Section>
  );
}

export function ChipMatrix() {
  return (
    <Section title="Chips, every tone and size">
      <Sub>Tones</Sub>
      <Row className="gap-2">
        {CHIP_TONES.map((tone) => (
          <Chip key={tone} tone={tone}>
            {tone}
          </Chip>
        ))}
      </Row>
      <Sub>Sizes: xs, sm (24), md (28), lg (32)</Sub>
      <Row className="gap-2">
        <Chip size="xs" tone="lime-flat">
          xs
        </Chip>
        <Chip size="sm">sm</Chip>
        <Chip size="md">md</Chip>
        <Chip size="lg">lg</Chip>
        <Chip size="sm" tone="lime">
          sm
        </Chip>
        <Chip size="md" tone="lime">
          md
        </Chip>
        <Chip size="lg" tone="lime">
          lg
        </Chip>
      </Row>
      <Sub>Weights, dots, icons and links</Sub>
      <Row className="gap-2">
        <Chip weight="normal">normal</Chip>
        <Chip weight="medium">medium</Chip>
        <Chip weight="semibold">semibold</Chip>
        <Chip weight="bold">bold</Chip>
        <Chip tone="positive" dot>
          With a dot
        </Chip>
        <Chip tone="ink" dot dotTone="lime">
          Live · selected
        </Chip>
        <Chip tone="neutral" href="#chips-link">
          A link chip
        </Chip>
        <Chip tone="ink" href="#chips-link" external>
          External link chip
        </Chip>
      </Row>
      <span id="chips-link" className="text-ink-3 text-micro">
        Status tones always carry a dot, an icon or words. The rule tone keeps its own metrics.
      </span>
    </Section>
  );
}

export function CardMatrix() {
  return (
    <Section title="Cards">
      <div className="grid-fit-[240px] gap-4">
        <Card className="flex flex-col gap-2">
          <CardHeader level={3} size="sm" title="default" description="White, 1px line." />
        </Card>
        <Card variant="selected" className="flex flex-col gap-2">
          <CardHeader level={3} size="sm" title="selected" description="White, 1.5px ink." />
        </Card>
        <Card variant="lime" className="flex flex-col gap-2">
          <CardHeader level={3} size="sm" title="lime" />
          <span className="text-sm">Lime fill, 1.5px ink.</span>
        </Card>
        <Card variant="lime-soft" className="flex flex-col gap-2">
          <CardHeader level={3} size="sm" title="lime-soft" />
          <span className="text-ink-2 text-sm">Lime soft fill, 1.5px ink.</span>
        </Card>
        <Card variant="note">note: sunken, radius 16, no border, ink-2 text.</Card>
        <Card variant="hero" padding={24} className="flex flex-col gap-2">
          <span className="font-display text-title-xs">hero</span>
          <span className="text-on-ink-2 text-sm">Ink panel, radius 28.</span>
        </Card>
      </div>
      <Sub>Card headers</Sub>
      <div className="grid-fit-[320px] gap-4">
        <Card className="flex flex-col gap-4">
          <CardHeader
            level={3}
            size="lg"
            lead={<TokenPair symbol0="LUSD" symbol1="LETH" />}
            title="LUSD / LETH"
            aside={<Chip tone="neutral">0.30% fee</Chip>}
          />
          <Note>size lg, a token pair in front, a chip at the right</Note>
        </Card>
        <Card className="flex flex-col gap-4">
          <CardHeader
            level={3}
            lead={<StepBadge n={1} />}
            title="Pick a strategy"
            description="It decides when your range moves. You set the limits."
          />
          <Note>size md, a step badge in front, a description</Note>
        </Card>
        <Card className="flex flex-col gap-4">
          <CardHeader
            level={3}
            size="sm"
            title="Your limits"
            aside={
              <Button variant="quiet" labelSize="sm">
                Edit
              </Button>
            }
          />
          <Note>size sm, a quiet button at the right</Note>
        </Card>
      </div>
    </Section>
  );
}

export function FieldMatrix() {
  const [twap, setTwap] = useState(30);
  const [history, setHistory] = useState(240);
  const [on, setOn] = useState(true);
  const [off, setOff] = useState(false);
  const [auto, setAuto] = useState(true);
  const [bare, setBare] = useState(false);

  return (
    <Section title="Fields, sliders and switches">
      <div className="grid-fit-[220px] gap-x-3 gap-y-4">
        <Field
          label="You deposit"
          labelAside="Balance 1,000.00"
          size="amount"
          unit="LUSD"
          defaultValue="250"
          inputMode="decimal"
        />
        <Field
          label="Amount with an error"
          size="amount"
          unit="LETH"
          defaultValue="9999"
          inputMode="decimal"
          error="You only have 12.5 LETH. Enter a smaller amount."
        />
        <Field
          label="Price drift allowed"
          prefix="±"
          unit="%"
          term="maxTwapDeviation"
          helper="checked on every move"
          defaultValue="1.5"
          inputMode="decimal"
        />
        <Field label="Contract address" mono defaultValue={SAMPLE_ADDRESS} spellCheck={false} />
        <Field
          label="Lower tick"
          labelTone="quiet"
          helper="Price 0.9876"
          helperSize="caption"
          defaultValue="-240"
          inputMode="numeric"
        />
        <Field label="Token symbol unit" unit="LETH" unitTone="strong" placeholder="0.0" />
        <Field label="Disabled" unit="ticks" defaultValue="240" disabled />
        <Field label="Position id" labelHidden placeholder="Label hidden, placeholder shown" />
      </div>
      <div className="grid-fit-[260px] gap-x-7 gap-y-4 border-line border-t pt-4">
        <Slider
          label="Average price window"
          tone="cobalt"
          min={1}
          max={60}
          value={twap}
          onChange={setTwap}
          format={(value) => `${value} min`}
          term="twapWindow"
          helper="longer is steadier"
        />
        <Slider
          label="History to replay"
          labelWeight="semibold"
          min={60}
          max={720}
          step={60}
          value={history}
          onChange={setHistory}
          format={(value) => `${value} swaps`}
        />
        <Slider
          label="With an error"
          min={0}
          max={10}
          value={0}
          onChange={setTwap}
          error="Pick at least 1."
        />
        <Slider label="Disabled" min={0} max={10} value={4} onChange={setTwap} disabled />
      </div>
      <Row className="gap-x-7 border-line border-t pt-4">
        <Switch label="Disabled, on" checked={on} onChange={setOn} disabled />
        <Switch label="Disabled, off" checked={off} onChange={setOff} disabled />
        <Switch
          label="Automatic moves"
          checked={auto}
          onChange={setAuto}
          onText="Automatic"
          offText="Manual"
        />
        <Switch
          label="Track only, no words"
          checked={bare}
          onChange={setBare}
          onText={null}
          offText={null}
        />
      </Row>
    </Section>
  );
}

type Strategy = 'trailing' | 'volatility' | 'manual';
type Filter = 'all' | 'auto' | 'manual' | 'closed';

export function ChoiceMatrix() {
  const [strategy, setStrategy] = useState<Strategy>('trailing');
  const [width, setWidth] = useState<number | null>(null);
  const [network, setNetwork] = useState<'one' | 'two' | 'three'>('one');
  const [direction, setDirection] = useState<'up' | 'down'>('up');
  const [filter, setFilter] = useState<Filter>('all');
  const [pins, setPins] = useState<readonly number[]>([1, 3]);
  const [quick, setQuick] = useState<number | null>(50);

  return (
    <Section title="Choice cards and pills">
      <Sub>Group of large cards: one tab stop, arrow keys move and select</Sub>
      <ChoiceGroup
        label="Strategy"
        value={strategy}
        onChange={setStrategy}
        className="grid-fit-[220px] gap-3"
      >
        <ChoiceCard
          value="trailing"
          title="TrailingRange"
          description="Follows the price at a fixed width."
          footer={
            <Chip tone="lime" size="sm">
              Leader
            </Chip>
          }
        />
        <ChoiceCard
          value="volatility"
          title="VolatilityWidth"
          description="Widens when the market is jumpy."
        />
        <ChoiceCard
          value="manual"
          title="Disabled option"
          description="Skipped by the arrow keys."
          disabled
        />
      </ChoiceGroup>
      <div className="grid-fit-[280px] gap-6">
        <div className="flex flex-col gap-2">
          <Sub>Small, nothing selected yet</Sub>
          <ChoiceGroup
            label="Range width"
            size="sm"
            value={width}
            onChange={setWidth}
            className="grid grid-cols-3 gap-2"
          >
            <ChoiceCard value={1} title="Narrow" description="more fees" />
            <ChoiceCard value={2} title="Medium" description="balanced" />
            <ChoiceCard value={3} title="Wide" description="fewer moves" />
          </ChoiceGroup>
        </div>
        <div className="flex flex-col gap-2">
          <Sub>Rows, one already in effect</Sub>
          <ChoiceGroup
            label="Network"
            size="row"
            value={network}
            onChange={setNetwork}
            className="flex flex-col gap-2"
          >
            <ChoiceCard
              value="one"
              title="First network"
              description="Selected rows show the check."
            />
            <ChoiceCard
              value="two"
              title="Second network"
              titleAside={
                <Mono size={12} className="text-ink-3">
                  aside in mono
                </Mono>
              }
              description="A title aside replaces the check."
            />
            <ChoiceCard
              value="three"
              title="Third network"
              current
              description="Dashed, not selectable, tagged."
            />
          </ChoiceGroup>
        </div>
        <div className="flex flex-col gap-2">
          <Sub>Tiles</Sub>
          <ChoiceGroup
            label="Direction"
            size="tile"
            value={direction}
            onChange={setDirection}
            className="grid grid-cols-2 gap-2"
          >
            <ChoiceCard
              value="up"
              icon={<ArrowUpRight size={18} strokeWidth={2.6} aria-hidden="true" />}
              title="Up"
              description="Price rises"
            />
            <ChoiceCard
              value="down"
              icon={<ArrowDownRight size={18} strokeWidth={2.6} aria-hidden="true" />}
              title="Down"
              description="Price falls"
            />
          </ChoiceGroup>
        </div>
      </div>
      <div className="flex flex-col gap-3 border-line border-t pt-4">
        <SegmentedPills
          label="Showing"
          options={[
            { value: 'all', label: 'All' },
            {
              value: 'auto',
              label: (
                <>
                  On autopilot
                  <Chip size="xs" tone="lime-flat">
                    Auto
                  </Chip>
                </>
              ),
            },
            { value: 'manual', label: 'Manual' },
            { value: 'closed', label: 'Disabled', disabled: true },
          ]}
          value={filter}
          onChange={setFilter}
        />
        <SegmentedPills
          ariaLabel="Pinned positions (several may be pressed)"
          options={[1, 2, 3, 4].map((n) => ({ value: n, label: `#${n}` }))}
          value={pins}
          onChange={(n) =>
            setPins(pins.includes(n) ? pins.filter((pin) => pin !== n) : [...pins, n])
          }
          trailing={
            <Button variant="quiet" labelSize="sm" size="sm" onClick={() => setPins([])}>
              Clear pins
            </Button>
          }
        />
        <SegmentedPills
          shape="box"
          label="Set both to"
          options={[
            { value: 25, label: '25%' },
            { value: 50, label: '50%' },
            { value: 100, label: 'Max' },
          ]}
          value={quick}
          onChange={setQuick}
        />
        <nav aria-label="Example navigation" id="nav-pills" className="flex flex-wrap gap-1">
          <a href="#nav-pills" aria-current="page" className={navPillClass}>
            Overview
          </a>
          <a href="#nav-pills" className={navPillClass}>
            Compare
          </a>
          <a href="#nav-pills" className={navPillClass}>
            Open a position
          </a>
          <a href="#nav-pills" className={navPillClass}>
            My positions
          </a>
        </nav>
      </div>
    </Section>
  );
}

import { Shield, Zap } from 'lucide-react';
import { useState } from 'react';
import {
  Button,
  Chip,
  ChoiceCard,
  Field,
  Notice,
  RangeTrack,
  Slider,
  StatTile,
  Switch,
  ToastRegion,
} from '..';
import { Extras } from './Extras';
import { Note, Row, Section, Sub, Swatch, TypeRow } from './parts';

/**
 * Dev-only gallery of every primitive. The first four rows follow DesignSystem.dc.html so the two
 * can be compared side by side; the sections after that cover the variants and states the board
 * does not draw. Every number and address here is made up.
 */
export function Gallery() {
  const [moves, setMoves] = useState(6);
  const [autoOn, setAutoOn] = useState(true);
  const [autoOff, setAutoOff] = useState(false);
  const [choice, setChoice] = useState<'trailing' | 'volatility'>('trailing');

  return (
    <main className="mx-auto flex max-w-360 flex-col gap-6 px-4 py-8 lg:p-14">
      <div className="flex min-h-11 flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h1 className="font-display text-figure lg:leading-5.5">Design system</h1>
        <span className="font-mono text-caption text-ink-3">
          Tokens and components used on every screen
        </span>
      </div>

      <Section title="Colour">
        <div className="flex flex-col gap-7 lg:flex-row">
          <div className="flex min-w-0 flex-col gap-2 lg:flex-[4_1_0]">
            <Sub>Neutrals</Sub>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Swatch
                className="border border-line bg-ground"
                name="Ground"
                value="#F1F3F6 · page"
              />
              <Swatch
                className="border border-line bg-surface"
                name="Surface"
                value="#FFFFFF · cards"
              />
              <Swatch className="bg-sunken" name="Sunken" value="#E8EBF0 · tracks" />
              <Swatch className="bg-line" name="Line" value="#DCE1E8 · dividers" />
              <Swatch className="bg-line-strong" name="Line strong" value="#B4BDC9 · inputs" />
              <Swatch className="bg-ink-3" name="Ink 3" value="#5A6474 · captions" />
              <Swatch className="bg-ink-2" name="Ink 2" value="#3A4352 · body" />
              <Swatch className="bg-ink" name="Ink" value="#10131A · text, outlines" />
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-2 lg:flex-[2_1_0]">
            <Sub>Brand</Sub>
            <div className="grid grid-cols-2 gap-3">
              <Swatch
                className="border-edge border-ink bg-lime"
                name="Lime"
                value="#C8F03C · live, yours"
              />
              <Swatch
                className="border border-line bg-lime-soft"
                name="Lime soft"
                value="#F0FBC9 · selected"
              />
              <Swatch className="bg-cobalt" name="Cobalt" value="#2B3FE8 · data, links" />
              <Swatch className="bg-cobalt-soft" name="Cobalt soft" value="#E8EBFE · info" />
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-2 lg:flex-[3_1_0]">
            <Sub>Status, always paired with an icon or sign</Sub>
            <div className="grid grid-cols-3 gap-3">
              <Swatch className="bg-positive" name="Positive" value="#0A7B4F" />
              <Swatch className="bg-negative" name="Negative" value="#C4204A" />
              <Swatch className="bg-warning" name="Warning" value="#9A5B00" />
              <Swatch className="bg-positive-soft" name="Positive soft" value="#E2F5EB" />
              <Swatch className="bg-negative-soft" name="Negative soft" value="#FCE8ED" />
              <Swatch className="bg-warning-soft" name="Warning soft" value="#FFF2D4" />
            </div>
          </div>
        </div>
      </Section>

      <div className="flex flex-col items-stretch gap-6 lg:flex-row">
        <Section title="Type" className="lg:flex-[1_1_0]">
          <TypeRow
            sample={<span className="font-display text-display">On a leash</span>}
            name="Display"
            spec="Space Grotesk 600 · 58/60"
          />
          <TypeRow
            sample={<span className="font-display text-page">Compare strategies</span>}
            name="Page title"
            spec="Space Grotesk 600 · 38/44"
          />
          <TypeRow
            sample={<span className="font-display text-title">Set your guardrails</span>}
            name="Section"
            spec="Space Grotesk 600 · 22/28"
          />
          <TypeRow
            sample={
              <span className="block max-w-100 text-ink-2">
                The hook checks every move against these on-chain. A move that breaks one simply
                does not happen.
              </span>
            }
            name="Body"
            spec="Inter 400 · 15/22"
          />
          <TypeRow
            sample={<span className="text-caption text-ink-3">1 of 3 moves used today</span>}
            name="Caption"
            spec="Inter 400 · 13/18"
          />
          <TypeRow
            sample={
              <span className="font-display text-figure tabular-nums">
                12.3456 <span className="font-medium text-body text-ink-3">LETH</span>
              </span>
            }
            name="Figure, tabular"
            spec="Space Grotesk 600 · 28/34"
          />
          <TypeRow
            sample={<span className="font-mono text-caption">maxTwapDeviation · 0x12ab…34cd</span>}
            name="Contract terms, addresses"
            spec="JetBrains Mono 400 · 13"
            last
          />
        </Section>

        <Section title="Shape and space" className="lg:flex-[1_1_0]">
          <Sub>Corner radius</Sub>
          <div className="flex flex-wrap items-end gap-4">
            {(
              [
                ['rounded-control', '12', 'controls'],
                ['rounded-tile', '14', 'tiles'],
                ['rounded-card', '20', 'cards'],
                ['rounded-hero', '28', 'hero'],
              ] as const
            ).map(([radius, value, use]) => (
              <div key={radius} className="flex flex-col items-center gap-1.5">
                <div className={`size-18 border-edge border-ink ${radius}`} />
                <span className="text-center text-ink-3 text-micro">
                  {value}
                  <br />
                  {use}
                </span>
              </div>
            ))}
            <div className="flex flex-col items-center gap-1.5">
              <div className="h-11 w-28 rounded-full border-edge border-ink" />
              <span className="text-center text-ink-3 text-micro">
                full
                <br />
                chips, nav
              </span>
            </div>
          </div>
          <Sub>Spacing steps</Sub>
          <div className="flex flex-wrap items-end gap-3.5">
            {(
              [
                ['w-1', '4'],
                ['w-2', '8'],
                ['w-3', '12'],
                ['w-4', '16'],
                ['w-6', '24'],
                ['w-8', '32'],
                ['w-12', '48'],
                ['w-14', '56'],
              ] as const
            ).map(([width, value]) => (
              <div key={width} className="flex flex-col items-center gap-1.5">
                <div className={`h-12 border border-ink bg-lime ${width}`} />
                <span className="text-ink-3 text-micro leading-[22px]">{value}</span>
              </div>
            ))}
          </div>
          <Sub>Edges</Sub>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <div className="h-14 rounded-tile border border-line bg-surface" />
              <Note>1px Line. Something to read.</Note>
            </div>
            <div className="flex flex-col gap-1.5">
              <div className="h-14 rounded-tile border-edge border-ink bg-surface" />
              <Note>1.5px Ink. Selected, or yours to act on.</Note>
            </div>
            <div className="flex flex-col gap-1.5">
              <div className="mb-0.75 h-13.25 rounded-tile border-edge border-ink bg-lime shadow-sticker" />
              <Note>Ink edge plus 3px drop. The one main action.</Note>
            </div>
          </div>
          <p className="text-caption text-ink-3 leading-[19px]">
            No blurred shadows and no gradients. Touch targets are 44px or taller. Focus is a 2px
            cobalt ring, 2px away from the control.
          </p>
        </Section>
      </div>

      <div className="flex flex-col items-stretch gap-6 lg:flex-row">
        <Section title="Buttons" className="lg:flex-[1_1_0]">
          <Row className="gap-x-4">
            <Button variant="main">Deposit with TrailingRange</Button>
            <Button variant="main" data-pressed="">
              Pressed
            </Button>
          </Row>
          <Note>Main action. One per screen. It sinks 3px when pressed.</Note>
          <Row>
            <Button variant="strong">Claim LETH</Button>
            <Button variant="outline">Look up</Button>
            <Button variant="plain">Edit guardrails</Button>
            <Button variant="quiet">Clear pins</Button>
          </Row>
          <Note>Strong, outline, plain and quiet, in falling order of weight.</Note>
          <Row>
            <Button variant="danger">Withdraw</Button>
            <Button variant="danger-solid">Yes, withdraw</Button>
            <Button variant="strong" size="md" disabledReason="Nothing to claim">
              Claim LETH
            </Button>
            <Button variant="strong" busy busyLabel="Waiting for wallet">
              Claim LETH
            </Button>
          </Row>
          <Note>Destructive, its confirmation, disabled (says why) and busy.</Note>
        </Section>

        <Section title="Inputs" className="lg:flex-[1_1_0]">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field
              label="Widest range"
              unit="ticks"
              term="maxWidth"
              defaultValue="480"
              inputMode="numeric"
            />
            <Field
              label="Focused"
              unit="ticks"
              helper="Cobalt ring"
              defaultValue="480"
              inputMode="numeric"
              data-gallery-focus=""
            />
            <Field
              label="Widest range"
              unit="ticks"
              defaultValue="60"
              inputMode="numeric"
              error="Must be at least the narrowest range (240)."
            />
          </div>
          <div className="flex flex-wrap items-center gap-x-7 gap-y-3 border-line border-t pt-4">
            <Slider
              className="min-w-50 flex-[1_1_0]"
              label="Moves per day"
              min={0}
              max={24}
              value={moves}
              onChange={setMoves}
              format={(value) => `${value} per UTC day`}
            />
            <Switch label="Automatic moves" checked={autoOn} onChange={setAutoOn} />
            <Switch
              label="Automatic moves (second example)"
              checked={autoOff}
              onChange={setAutoOff}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 border-line border-t pt-4 sm:grid-cols-2">
            <ChoiceCard
              title="TrailingRange"
              description="Choice card, selected"
              selected={choice === 'trailing'}
              onSelect={() => setChoice('trailing')}
            />
            <ChoiceCard
              title="VolatilityWidth"
              description="Choice card, not selected"
              selected={choice === 'volatility'}
              onSelect={() => setChoice('volatility')}
            />
          </div>
          <Note>
            Every field leads with a plain label and a unit. The contract name sits below in mono.
          </Note>
        </Section>
      </div>

      <div className="flex flex-col items-stretch gap-6 lg:flex-row">
        <Section title="Chips and messages" className="lg:flex-[1_1_0]">
          <div className="flex flex-wrap gap-2">
            <Chip tone="lime">On autopilot</Chip>
            <Chip tone="lime" weight="bold">
              Leader
            </Chip>
            <Chip tone="info">Yours</Chip>
            <Chip tone="outline">Manual</Chip>
            <Chip tone="neutral">0.30% fee</Chip>
            <Chip tone="positive" dot>
              Live on-chain
            </Chip>
            <Chip tone="warning" dot>
              Not deployed yet
            </Chip>
            <Chip tone="negative" dot>
              Network offline
            </Chip>
            <Chip tone="info" icon={<Zap size={14} strokeWidth={2.2} aria-hidden="true" />}>
              A move is ready
            </Chip>
            <Chip tone="warning" icon={<Shield size={14} strokeWidth={2.2} aria-hidden="true" />}>
              Blocked by your rules: −50 to +250
            </Chip>
          </div>
          <Notice tone="success" title="Position opened with TrailingRange.">
            Automatic moves are on.
          </Notice>
          <Notice tone="error" title="That move was not allowed." code="RateLimited">
            The daily move limit for this position has been reached.
          </Notice>
          <Notice tone="warning" title="Your wallet is on another network.">
            Switch to Unichain Sepolia to continue.
          </Notice>
          <Note>
            Messages say what happened in plain words first. The contract error name follows in
            mono.
          </Note>
        </Section>

        <Section title="Data" className="lg:flex-[1_1_0]">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <StatTile label="Current price" value="1.0040" sub="tick +40" />
            <StatTile
              label="vs doing nothing"
              value="+1.23%"
              tone="positive"
              trend="up"
              sub="+123.0 bps"
            />
            <StatTile
              label="vs doing nothing"
              value="−4.56%"
              tone="negative"
              trend="down"
              sub="−456.0 bps"
            />
          </div>
          <Sub>Range track</Sub>
          <RangeTrack
            describe="Range track showing a dashed benchmark range, a lime current range and a cobalt price marker"
            domain={{ min: 0, max: 100 }}
            benchmark={{ lower: 22, upper: 52 }}
            range={{ lower: 44, upper: 74 }}
            price={50}
            priceLabel="Price"
            labels={[
              { text: 'Benchmark, dashed', at: 22, tone: 'muted' },
              { text: 'Your range, lime', at: 74, align: 'end' },
            ]}
          />
          <Sub>Chart marks</Sub>
          <div className="flex flex-wrap gap-x-5 gap-y-2.5 text-caption text-ink-2">
            <span className="inline-flex items-center gap-2">
              <span className="h-0.75 w-5 rounded-marker bg-ink" />
              Price, ink line
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="h-0 w-5 border-cobalt border-t-2 border-dashed" />
              Average, cobalt dashes
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="h-3 w-5 rounded-swatch border border-lime-edge border-dashed bg-lime-band" />
              Range, lime band
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="size-3 rounded-full border-2 border-ink bg-lime" />
              Latest
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="size-3 rounded-full border-[2.5px] border-warning bg-white" />
              Out of range, hollow
            </span>
          </div>
          <Note>
            Gains and losses always carry a sign and an arrow, never colour alone. Series differ by
            line style as well as hue.
          </Note>
        </Section>
      </div>

      <Extras />
      <ToastRegion />
    </main>
  );
}

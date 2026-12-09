import { Crosshair, type LucideIcon, SlidersHorizontal, Trophy } from 'lucide-react';
import { Card, StepBadge } from '../../ui';

const STEPS: readonly { title: string; body: string; Icon: LucideIcon }[] = [
  {
    title: 'You set the rails',
    body: 'Max width, max shift, move frequency, capital in range. Pause anytime.',
    Icon: SlidersHorizontal,
  },
  {
    title: 'The strategy only picks a range',
    body: 'Never holds or swaps your tokens. Moves ride on swaps, no keepers.',
    Icon: Crosshair,
  },
  {
    title: 'It is paid only for beating "do nothing"',
    body: 'Fee on gains over a hold benchmark, at TWAP.',
    Icon: Trophy,
  },
];

/** The three promises, in order. Static copy. */
export function HowItWorks() {
  return (
    <section aria-label="How it works" className="grid-fit-[300px] gap-4">
      {STEPS.map(({ title, body, Icon }, index) => (
        <Card key={title} as="div" className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <StepBadge n={index + 1} />
            <Icon size={22} strokeWidth={2} aria-hidden="true" className="text-ink-3" />
          </div>
          <h2 className="mt-1 font-display text-title-sm tracking-section">{title}</h2>
          <p className="text-pretty text-ink-2">{body}</p>
        </Card>
      ))}
    </section>
  );
}

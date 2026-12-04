import { Card, StepBadge } from '../../ui';

const STEPS: readonly { title: string; body: string }[] = [
  {
    title: 'You set the rails',
    body: 'Choose how wide the range may be, how far it may shift, how often it may move and how much of your money must stay working. Change the rules or pause all moves whenever you like.',
  },
  {
    title: 'The strategy only picks a range',
    body: "It cannot hold your funds and it never swaps them. Moves happen on their own inside other people's swaps, so there are no bots or keepers to run.",
  },
  {
    title: 'It is paid only for beating "do nothing"',
    body: 'A tiny marker stays at your starting range as the benchmark. The strategy earns a share of what it adds above that, valued at the average price. No outperformance, no fee.',
  },
];

/** The three promises, in order. Static copy. */
export function HowItWorks() {
  return (
    <section aria-label="How it works" className="grid-fit-[300px] gap-4">
      {STEPS.map((step, index) => (
        <Card key={step.title} as="div" className="flex flex-col gap-2.5">
          <StepBadge n={index + 1} />
          <h2 className="mt-1 font-display text-title-sm tracking-section">{step.title}</h2>
          <p className="text-pretty text-ink-2">{step.body}</p>
        </Card>
      ))}
    </section>
  );
}

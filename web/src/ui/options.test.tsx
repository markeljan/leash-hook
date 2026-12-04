/**
 * The options added after the six screens were built (integration backlog, part A). Every test
 * also pins the behaviour a call site gets when it does not pass the new option.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { Button, buttonClass } from './Button';
import { CardHeader } from './Card';
import { Chip, chipClass } from './Chip';
import { ChoiceCard, ChoiceGroup } from './ChoiceCard';
import { Field } from './Field';
import { Notice } from './Notice';
import { Skeleton } from './Skeleton';
import { Figure, StatTile } from './Stat';
import { STEP_FAILED_TEXT, StepBadge, StepItem, StepList } from './Steps';
import { Mono } from './Text';

afterEach(cleanup);

function classesOf(element: Element | null | undefined): string[] {
  return (element?.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);
}

describe('StepItem failed', () => {
  test('says it failed in words, for the eye and for assistive tech', () => {
    render(
      <StepList label="Transaction progress">
        <StepItem state="done">Approve LUSD</StepItem>
        <StepItem state="failed">Confirm the deposit</StepItem>
        <StepItem state="pending" n={3}>
          Your position opens
        </StepItem>
      </StepList>,
    );
    const rows = within(screen.getByRole('list', { name: 'Transaction progress' })).getAllByRole(
      'listitem',
    );
    const failed = rows[1] as HTMLElement;
    // Words, not colour alone: a visible line and a prefix that is read out.
    expect(failed.textContent).toBe(`Failed: Confirm the deposit${STEP_FAILED_TEXT}`);
    expect(STEP_FAILED_TEXT).toBe('Did not go through');
    const line = within(failed).getByText('Did not go through');
    expect(classesOf(line)).toContain('text-negative');
    expect(within(failed).getByText('Failed:').className).toContain('sr-only');
    // The step itself is not muted and not the current step.
    expect(classesOf(within(failed).getByText('Confirm the deposit'))).toContain('font-semibold');
    expect(failed.getAttribute('aria-current')).toBeNull();
    // An icon in a red disc, the size of the done and active badges.
    const badge = failed.querySelector('[aria-hidden="true"]') as HTMLElement;
    expect(classesOf(badge)).toEqual(
      expect.arrayContaining(['bg-negative', 'text-white', 'size-7']),
    );
    expect(badge.querySelector('svg')).not.toBeNull();
    expect(badge.textContent).toBe('');
  });

  test('takes other words, or none', () => {
    const { rerender } = render(
      <StepItem state="failed" sub="You cancelled in your wallet" statusText="Cancelled">
        Approve LETH
      </StepItem>,
    );
    const row = screen.getByRole('listitem');
    expect(row.textContent).toBe('Cancelled: Approve LETHYou cancelled in your wallet');
    rerender(
      <StepItem state="failed" sub={null}>
        Approve LETH
      </StepItem>,
    );
    expect(screen.getByRole('listitem').textContent).toBe('Failed: Approve LETH');
  });

  test('the other states are as they were', () => {
    render(
      <StepList>
        <StepItem state="todo" n={1}>
          one
        </StepItem>
        <StepItem state="active" sub="Waiting for you">
          two
        </StepItem>
        <StepItem state="pending" n={3}>
          three
        </StepItem>
      </StepList>,
    );
    const [todo, active, pending] = screen.getAllByRole('listitem') as [
      HTMLElement,
      HTMLElement,
      HTMLElement,
    ];
    expect(todo.textContent).toBe('1one');
    expect(active.textContent).toBe('In progress: twoWaiting for you');
    expect(active.getAttribute('aria-current')).toBe('step');
    expect(classesOf(within(active).getByText('Waiting for you'))).toContain('text-ink-3');
    expect(pending.textContent).toBe('3three');
  });

  test('the badge alone shows the cross at every size', () => {
    const { container } = render(<StepBadge state="failed" size={24} n={2} />);
    const badge = container.firstElementChild as HTMLElement;
    expect(classesOf(badge)).toEqual(expect.arrayContaining(['bg-negative', 'size-6']));
    expect(badge.querySelector('svg')).not.toBeNull();
    expect(badge.textContent).toBe('');
  });
});

describe('Notice padding', () => {
  const pad = (element: HTMLElement) =>
    classesOf(element)
      .filter((name) => /^p[xy]?-/.test(name))
      .sort();

  test('default paddings are unchanged for every tone', () => {
    const expected = {
      info: ['px-4', 'py-3.5'],
      success: ['px-4', 'py-3.5'],
      'success-strong': ['p-4'],
      warning: ['px-4', 'py-3.5'],
      error: ['px-4', 'py-3.5'],
      neutral: ['px-3.5', 'py-3'],
      note: ['p-5'],
    } as const;
    for (const [tone, classes] of Object.entries(expected)) {
      const { container, unmount } = render(
        <Notice tone={tone as keyof typeof expected} announce="off">
          text
        </Notice>,
      );
      expect(pad(container.firstElementChild as HTMLElement), tone).toEqual([...classes]);
      unmount();
    }
  });

  test("'roomy' is 16px all round for the status tones and 14 by 16 for neutral", () => {
    const expected = {
      info: ['p-4'],
      success: ['p-4'],
      'success-strong': ['p-4'],
      warning: ['p-4'],
      error: ['p-4'],
      neutral: ['px-4', 'py-3.5'],
      note: ['p-5'],
    } as const;
    for (const [tone, classes] of Object.entries(expected)) {
      const { container, unmount } = render(
        <Notice tone={tone as keyof typeof expected} announce="off" padding="roomy">
          text
        </Notice>,
      );
      expect(pad(container.firstElementChild as HTMLElement), tone).toEqual([...classes]);
      unmount();
    }
  });

  test('the footnote panel sits on a 21px line, the other tones on the 20px of text-sm', () => {
    const { container, rerender } = render(
      <Notice tone="note" announce="off">
        footnote
      </Notice>,
    );
    const column = () => screen.getByText('footnote').parentElement as HTMLElement;
    expect(classesOf(column())).toEqual(expect.arrayContaining(['text-sm', 'leading-5.25']));
    rerender(
      <Notice tone="neutral" announce="off">
        footnote
      </Notice>,
    );
    expect(classesOf(column())).toContain('text-sm');
    expect(container.innerHTML).not.toContain('leading-5.25');
  });
});

describe('Button align and padding', () => {
  test('is centred by default and starts at the left with align="start"', () => {
    const centred = buttonClass({ variant: 'ghost', size: 'sm', fullWidth: true }).split(' ');
    expect(centred).toEqual(expect.arrayContaining(['justify-center', 'text-center']));
    expect(centred).not.toContain('justify-start');
    const start = buttonClass({
      variant: 'ghost',
      size: 'sm',
      fullWidth: true,
      align: 'start',
    }).split(' ');
    expect(start).toEqual(expect.arrayContaining(['justify-start', 'text-left', 'w-full']));
    expect(start).not.toContain('justify-center');
    expect(start).not.toContain('text-center');
    // Nothing else moves.
    expect(start.filter((name) => !['justify-start', 'text-left'].includes(name))).toEqual(
      centred.filter((name) => !['justify-center', 'text-center'].includes(name)),
    );
  });

  test('a menu row: a ghost button that keeps the role and tab index it is given', () => {
    const onClick = vi.fn();
    render(
      <div role="menu">
        <Button
          variant="ghost"
          size="sm"
          fullWidth
          align="start"
          role="menuitem"
          tabIndex={-1}
          onClick={onClick}
        >
          Copy address
        </Button>
        <Button
          variant="ghost"
          size="sm"
          fullWidth
          align="start"
          role="menuitem"
          tabIndex={-1}
          href="https://example.org/address"
          target="_blank"
          rel="noreferrer"
        >
          View on explorer
        </Button>
      </div>,
    );
    const [copy, explorer] = screen.getAllByRole('menuitem') as [HTMLElement, HTMLElement];
    expect(copy.tagName).toBe('BUTTON');
    expect(copy.getAttribute('tabindex')).toBe('-1');
    expect(classesOf(copy)).toEqual(
      expect.arrayContaining(['justify-start', 'w-full', 'min-h-11']),
    );
    fireEvent.click(copy);
    expect(onClick).toHaveBeenCalledTimes(1);
    // The link form keeps the role too (it used to be dropped).
    expect(explorer.tagName).toBe('A');
    expect(explorer.getAttribute('href')).toBe('https://example.org/address');
    expect(explorer.getAttribute('target')).toBe('_blank');
  });

  test('a link without a role has none, and a blocked one is still a link', () => {
    const { rerender } = render(<Button href="/x">Go</Button>);
    expect(screen.getByRole('link', { name: 'Go' }).getAttribute('role')).toBeNull();
    rerender(
      <Button href="/x" disabled>
        Go
      </Button>,
    );
    expect(screen.getByText('Go').getAttribute('role')).toBe('link');
    expect(screen.getByText('Go').getAttribute('href')).toBeNull();
  });

  test("padding 'roomy' adds 2px a side; the default is the design system board's", () => {
    const px = (options: Parameters<typeof buttonClass>[0]) =>
      buttonClass(options)
        .split(' ')
        .filter((name) => name.startsWith('px-'));
    // Default: 20 on a 48px strong button, 16 on a plain one.
    expect(px({ variant: 'strong' })).toEqual(['px-5']);
    expect(px({ variant: 'plain' })).toEqual(['px-4']);
    expect(px({ variant: 'strong', size: 'sm' })).toEqual(['px-4.5']);
    // Roomy: 22 and 18 (Settings "Save for this browser", the dialogs' Save and Cancel).
    expect(px({ variant: 'strong', padding: 'roomy' })).toEqual(['px-5.5']);
    expect(px({ variant: 'outline', padding: 'roomy' })).toEqual(['px-5.5']);
    expect(px({ variant: 'danger-solid', padding: 'roomy' })).toEqual(['px-5.5']);
    expect(px({ variant: 'plain', padding: 'roomy' })).toEqual(['px-4.5']);
    expect(px({ variant: 'strong', size: 'sm', padding: 'roomy' })).toEqual(['px-5']);
    expect(px({ variant: 'strong', size: 'lg', padding: 'roomy' })).toEqual(['px-5.5']);
    // Quiet and soft are not padded buttons; they stay.
    expect(px({ variant: 'quiet', padding: 'roomy' })).toEqual(px({ variant: 'quiet' }));
    expect(px({ variant: 'soft', padding: 'roomy' })).toEqual(px({ variant: 'soft' }));
    // The component passes both options on.
    render(
      <Button variant="strong" padding="roomy">
        Save for this browser
      </Button>,
    );
    expect(classesOf(screen.getByRole('button'))).toContain('px-5.5');
  });
});

describe('Field invalid, announceError and prefix', () => {
  test('invalid marks the input and keeps the helper', () => {
    render(
      <Field
        label="Upper tick"
        invalid
        helper="Price 1.0121"
        term="tickUpper"
        aria-describedby="shared-error"
        defaultValue="120"
      />,
    );
    const input = screen.getByLabelText('Upper tick');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    // The helper is still there and is still the description, after the shared message.
    const helper = screen.getByText(/Price 1\.0121/);
    expect(classesOf(helper)).toContain('text-ink-3');
    expect(helper.textContent).toBe('tickUpper · Price 1.0121');
    expect(input.getAttribute('aria-describedby')).toBe(`shared-error ${helper.id}`);
    expect(classesOf(input.parentElement)).toEqual(
      expect.arrayContaining(['border-edge', 'border-negative']),
    );
    expect(document.querySelector('.text-negative')).toBeNull();
  });

  test('without invalid or error the input is not marked', () => {
    render(<Field label="Upper tick" helper="Price 1.0121" defaultValue="120" />);
    const input = screen.getByLabelText('Upper tick');
    expect(input.getAttribute('aria-invalid')).toBeNull();
    expect(classesOf(input.parentElement)).toContain('border-line-strong');
    expect(classesOf(input.parentElement)).not.toContain('border-negative');
  });

  test('an error is an alert only when asked', () => {
    const { rerender } = render(
      <Field label="Address" error="Enter a 0x address" defaultValue="" />,
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('Enter a 0x address').getAttribute('role')).toBeNull();
    rerender(<Field label="Address" error="Enter a 0x address" announceError defaultValue="" />);
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe('Enter a 0x address');
    expect(screen.getByLabelText('Address').getAttribute('aria-describedby')).toBe(alert.id);
    // No error, nothing to announce.
    rerender(<Field label="Address" helper="Any wallet" announceError defaultValue="" />);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('the gap after a prefix is inside the input, so the input starts at the sign', () => {
    const { rerender } = render(<Field label="Stay near" prefix="±" defaultValue="400" />);
    const input = () => screen.getByLabelText('Stay near');
    const sign = screen.getByText('±');
    expect(classesOf(sign)).not.toContain('pr-1');
    expect(sign.nextElementSibling).toBe(input());
    expect(classesOf(input())).toContain('pl-1');
    rerender(<Field label="Stay near" defaultValue="400" />);
    expect(classesOf(input())).not.toContain('pl-1');
  });
});

describe('Skeleton height', () => {
  const heights = (element: Element | null) =>
    classesOf(element).filter((name) => /^!?h-/.test(name) || /:h-/.test(name));

  test('each shape has its own height', () => {
    const { container, rerender } = render(<Skeleton />);
    expect(heights(container.firstElementChild)).toEqual(['h-4']);
    rerender(<Skeleton shape="tile" />);
    expect(heights(container.firstElementChild)).toEqual(['h-21']);
    rerender(<Skeleton shape="panel" className="col-span-2 min-h-10" />);
    expect(heights(container.firstElementChild)).toEqual(['h-24']);
  });

  test('a height in className replaces it instead of joining it', () => {
    const { container, rerender } = render(<Skeleton shape="panel" className="h-16" />);
    expect(heights(container.firstElementChild)).toEqual(['h-16']);
    expect(classesOf(container.firstElementChild)).toEqual(
      expect.arrayContaining(['bg-sunken', 'rounded-tile']),
    );
    rerender(<Skeleton shape="panel" className="my-1 h-16!" />);
    expect(heights(container.firstElementChild)).toEqual(['h-16!']);
    rerender(<Skeleton shape="tile" className="h-full w-full" />);
    expect(heights(container.firstElementChild)).toEqual(['h-full']);
  });

  test('a height behind a breakpoint is added to the shape, which still rules below it', () => {
    const { container } = render(<Skeleton shape="panel" className="sm:h-16" />);
    expect(heights(container.firstElementChild)).toEqual(['h-24', 'sm:h-16']);
  });
});

describe('Mono', () => {
  test('passes span attributes through', () => {
    render(
      <Mono size={12} className="text-ink-3" aria-hidden="true" title="maxWidth" data-term="1">
        maxWidth
      </Mono>,
    );
    const mono = screen.getByText('maxWidth');
    expect(mono.getAttribute('aria-hidden')).toBe('true');
    expect(mono.getAttribute('title')).toBe('maxWidth');
    expect(mono.getAttribute('data-term')).toBe('1');
    expect(classesOf(mono)).toEqual(['font-mono', 'text-micro', 'text-ink-3']);
  });

  test('takes an accessible name and an id, and is a plain span without them', () => {
    const { rerender } = render(
      <Mono id="hook" aria-label="LeashHook contract address">
        0x12ab…34cd
      </Mono>,
    );
    expect(screen.getByLabelText('LeashHook contract address').id).toBe('hook');
    rerender(<Mono>0x12ab…34cd</Mono>);
    const plain = screen.getByText('0x12ab…34cd');
    expect(plain.getAttributeNames()).toEqual(['class']);
  });
});

describe('StatTile and Figure', () => {
  test("the unit of a large figure keeps the figure's line; a medium one inherits everything", () => {
    const { rerender } = render(<Figure value="8" unit="/ 512" />);
    expect(classesOf(screen.getByText('/ 512'))).toEqual(
      // 8.5 spacing units are the 34px line of `text-figure`. A numbered leading sets
      // --tw-leading, which `text-body` reads; `leading-[inherit]` lost to it in the built CSS.
      expect.arrayContaining(['text-body', 'leading-8.5', 'font-medium', 'text-ink-3']),
    );
    expect(classesOf(screen.getByText('/ 512'))).not.toContain('leading-[inherit]');
    rerender(<Figure value="8" unit="/ 512" size="md" />);
    expect(classesOf(screen.getByText('/ 512'))).toEqual(['font-medium', 'text-ink-3']);
  });

  test('compact density: 14 by 16 padding, 2px gap and the label on a 22px line', () => {
    const { container, rerender } = render(
      <StatTile size="md" density="compact" label="Your LUSD" value="1,000.00" />,
    );
    expect(classesOf(container.firstElementChild)).toEqual(
      expect.arrayContaining(['gap-0.5', 'px-4', 'py-3.5']),
    );
    expect(classesOf(screen.getByText('Your LUSD'))).toContain('leading-5.5');
    // Default density is untouched.
    rerender(<StatTile size="md" label="Your LUSD" value="1,000.00" />);
    expect(classesOf(container.firstElementChild)).toEqual(
      expect.arrayContaining(['gap-1', 'p-4']),
    );
    expect(classesOf(screen.getByText('Your LUSD'))).toEqual(['text-caption', 'text-ink-3']);
  });

  test('the sub line wraps unless subNoWrap is set', () => {
    const { rerender } = render(
      <StatTile label="On autopilot" value="2" sub="positions in the auto queue" />,
    );
    expect(classesOf(screen.getByText('positions in the auto queue'))).toEqual([
      'text-caption',
      'text-ink-2',
    ]);
    rerender(
      <StatTile label="On autopilot" value="2" sub="positions in the auto queue" subNoWrap />,
    );
    expect(classesOf(screen.getByText('positions in the auto queue'))).toEqual(
      expect.arrayContaining(['truncate', '-mr-3']),
    );
    // Beside an action there is no padding to borrow.
    rerender(
      <StatTile
        label="Claimable"
        value="0.1"
        sub="positions in the auto queue"
        subNoWrap
        action={<button type="button">Claim</button>}
      />,
    );
    const sub = classesOf(screen.getByText('positions in the auto queue'));
    expect(sub).toContain('truncate');
    expect(sub).not.toContain('-mr-3');
  });
});

describe('Chip lg-tight and external hint', () => {
  test('lg-tight is the 30px box with 12px sides and 14px text; md and lg are as before', () => {
    expect(chipClass({ size: 'lg-tight' }).split(' ')).toEqual(
      expect.arrayContaining(['min-h-7.5', 'px-3', 'text-sm']),
    );
    expect(chipClass({ size: 'md' }).split(' ')).toEqual(
      expect.arrayContaining(['min-h-7', 'px-3', 'text-caption']),
    );
    expect(chipClass({ size: 'lg' }).split(' ')).toEqual(
      expect.arrayContaining(['min-h-8', 'px-3.5', 'text-sm']),
    );
    expect(chipClass().split(' ')).toContain('min-h-7');
  });

  test('an external link chip says that it opens a new tab', () => {
    render(
      <Chip href="https://example.org" external>
        TrailingRange
      </Chip>,
    );
    const link = screen.getByRole('link', { name: 'TrailingRange (opens in a new tab)' });
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noreferrer');
    expect(within(link).getByText('(opens in a new tab)').className).toContain('sr-only');
  });

  test('the hint takes other words, can be switched off, and is absent on other chips', () => {
    const { rerender } = render(
      <Chip
        href="https://example.org"
        external
        externalHint="opens the block explorer in a new tab"
      >
        LeashHook
      </Chip>,
    );
    expect(
      screen.getByRole('link', { name: 'LeashHook (opens the block explorer in a new tab)' }),
    ).toBeTruthy();
    rerender(
      <Chip href="https://example.org" external externalHint={false}>
        LeashHook
      </Chip>,
    );
    expect(screen.getByRole('link').textContent).toBe('LeashHook');
    rerender(<Chip href="/settings">Network</Chip>);
    expect(screen.getByRole('link').textContent).toBe('Network');
    expect(screen.getByRole('link').getAttribute('target')).toBeNull();
    rerender(<Chip>Plain</Chip>);
    expect(screen.getByText('Plain').textContent).toBe('Plain');
  });
});

describe('ChoiceCard ariaLabel, disabledReason and spacing', () => {
  test('ariaLabel names the card, on its own and in a group', () => {
    const { rerender } = render(
      <ChoiceCard size="tile" title="+120" ariaLabel="Move the price up to tick +120" />,
    );
    expect(screen.getByRole('button', { name: 'Move the price up to tick +120' }).textContent).toBe(
      '+120',
    );
    rerender(
      <ChoiceGroup label="Target" value="a" onChange={() => {}}>
        <ChoiceCard value="a" title="+120" ariaLabel="Tick +120" />
        <ChoiceCard value="b" title="−120" />
      </ChoiceGroup>,
    );
    expect(screen.getByRole('radio', { name: 'Tick +120' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: '−120' }).getAttribute('aria-label')).toBeNull();
  });

  test('disabledReason disables the card, shows why and describes the button with it', () => {
    const onSelect = vi.fn();
    render(
      <ChoiceCard
        size="tile"
        title="+36"
        description="1.0036"
        disabledReason="Price now"
        onSelect={onSelect}
      />,
    );
    const card = screen.getByRole('button') as HTMLButtonElement;
    expect(card.disabled).toBe(true);
    // The reason takes the description's place.
    expect(card.textContent).toBe('+36Price now');
    const reason = within(card).getByText('Price now');
    expect(card.getAttribute('aria-describedby')).toBe(reason.id);
    expect(reason.id).not.toBe('');
    fireEvent.click(card);
    expect(onSelect).not.toHaveBeenCalled();
  });

  test('without a reason nothing is described and the description shows', () => {
    render(<ChoiceCard size="tile" title="+36" description="1.0036" disabled />);
    const card = screen.getByRole('button') as HTMLButtonElement;
    expect(card.disabled).toBe(true);
    expect(card.textContent).toBe('+361.0036');
    expect(card.getAttribute('aria-describedby')).toBeNull();
    expect(card.getAttribute('aria-label')).toBeNull();
    expect(within(card).getByText('1.0036').id).toBe('');
  });

  test("spacing 'roomy': 8px gaps, a 24px title row and no margin above the footer", () => {
    const { rerender } = render(
      <ChoiceCard
        size="lg"
        spacing="roomy"
        title="Unichain"
        titleAside="130"
        description="Mainnet."
        footer="chip"
      />,
    );
    const card = () => screen.getByRole('button');
    expect(classesOf(card())).toEqual(expect.arrayContaining(['gap-2', 'p-4', 'rounded-choice']));
    expect(classesOf(card())).not.toContain('gap-1.5');
    expect(classesOf(screen.getByText('Unichain').parentElement)).toContain('min-h-6');
    // No margin above the footer, and a flex row so that a chip keeps its own height.
    expect(classesOf(screen.getByText('chip'))).toEqual(['flex']);
    // No aside: the title still gets its 24px row.
    rerender(<ChoiceCard size="lg" spacing="roomy" title="Unichain" description="Mainnet." />);
    expect(classesOf(screen.getByText('Unichain').parentElement)).toContain('min-h-6');
    // Default spacing, and sizes that are not 'lg', are as before.
    rerender(
      <ChoiceCard
        size="lg"
        title="Unichain"
        titleAside="130"
        description="Mainnet."
        footer="chip"
      />,
    );
    expect(classesOf(card())).toContain('gap-1.5');
    expect(classesOf(screen.getByText('Unichain').parentElement)).not.toContain('min-h-6');
    expect(classesOf(screen.getByText('chip'))).toEqual(['mt-1']);
    rerender(<ChoiceCard size="sm" spacing="roomy" title="Tight" footer="chip" />);
    expect(classesOf(card())).toContain('gap-1');
    expect(classesOf(card())).not.toContain('gap-2');
  });
});

describe('CardHeader maxWidth and asideAlign', () => {
  test('default: no width limit and the aside centred', () => {
    render(
      <CardHeader title="Custom node and contracts" description="For developers." aside="chip" />,
    );
    const heading = screen.getByRole('heading', { level: 2 });
    const column = heading.parentElement as HTMLElement;
    const wrapper = column.parentElement as HTMLElement;
    expect(classesOf(column).some((name) => name.startsWith('max-w-'))).toBe(false);
    expect(classesOf(wrapper)).toContain('items-center');
    expect(classesOf(wrapper)).not.toContain('items-start');
  });

  test('maxWidth holds the title and description column; asideAlign="start" tops the aside', () => {
    render(
      <CardHeader
        title="Custom node and contracts"
        description="For developers."
        aside="chip"
        maxWidth={600}
        asideAlign="start"
      />,
    );
    const heading = screen.getByRole('heading', { level: 2 });
    const column = heading.parentElement as HTMLElement;
    const wrapper = column.parentElement as HTMLElement;
    expect(classesOf(column)).toContain('max-w-measure');
    expect(classesOf(heading).some((name) => name.startsWith('max-w-'))).toBe(false);
    expect(classesOf(wrapper)).toContain('items-start');
    expect(classesOf(wrapper)).not.toContain('items-center');
    expect(wrapper.textContent).toBe('Custom node and contractsFor developers.chip');
  });

  test('without a description the limit is on the heading itself', () => {
    render(<CardHeader title="A long title" maxWidth={720} />);
    expect(classesOf(screen.getByRole('heading', { level: 2 }))).toContain('max-w-intro-md');
  });
});

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { shortenAddress } from './AddressText';
import { Button } from './Button';
import { ChoiceCard, ChoiceGroup } from './ChoiceCard';
import { cn } from './cn';
import { Field } from './Field';
import { tokenPairLetters } from './Logo';
import { Slider } from './Slider';
import { trendOf } from './Stat';
import { Switch } from './Switch';

afterEach(cleanup);

function SwitchHarness({ disabled = false }: { disabled?: boolean }) {
  const [checked, setChecked] = useState(false);
  return (
    <Switch label="Automatic moves" checked={checked} onChange={setChecked} disabled={disabled} />
  );
}

function ChoiceHarness({ initial = 'a' }: { initial?: string | null }) {
  const [value, setValue] = useState<string | null>(initial);
  return (
    <>
      <ChoiceGroup label="Strategy" value={value} onChange={setValue}>
        <ChoiceCard value="a" title="Alpha" />
        <ChoiceCard value="b" title="Beta" description="second" />
        <ChoiceCard value="c" title="Gamma" disabled />
        <ChoiceCard value="d" title="Delta" />
      </ChoiceGroup>
      <output>{value ?? 'none'}</output>
    </>
  );
}

function SliderHarness() {
  const [value, setValue] = useState(4);
  return (
    <Slider
      label="Moves per day"
      min={0}
      max={24}
      value={value}
      onChange={setValue}
      format={(n) => `${n} per UTC day`}
      term="maxMovesPerDay"
    />
  );
}

describe('Switch', () => {
  test('is a real button with the switch role, so Space and Enter work it', () => {
    render(<SwitchHarness />);
    const control = screen.getByRole('switch', { name: 'Automatic moves' });
    expect(control.tagName).toBe('BUTTON');
    expect(control.getAttribute('type')).toBe('button');
    control.focus();
    expect(document.activeElement).toBe(control);
  });

  test('toggles, and says so in aria-checked and in words', () => {
    render(<SwitchHarness />);
    const control = screen.getByRole('switch');
    expect(control.getAttribute('aria-checked')).toBe('false');
    expect(control.textContent).toBe('Off');
    fireEvent.click(control);
    expect(control.getAttribute('aria-checked')).toBe('true');
    expect(control.textContent).toBe('On');
    fireEvent.click(control);
    expect(control.getAttribute('aria-checked')).toBe('false');
  });

  test('reports the next value', () => {
    const onChange = vi.fn();
    render(<Switch label="x" checked onChange={onChange} />);
    fireEvent.click(screen.getByRole('switch'));
    expect(onChange).toHaveBeenCalledWith(false);
  });

  test('does nothing while disabled', () => {
    render(<SwitchHarness disabled />);
    const control = screen.getByRole<HTMLButtonElement>('switch');
    expect(control.disabled).toBe(true);
    fireEvent.click(control);
    expect(control.getAttribute('aria-checked')).toBe('false');
  });
});

describe('ChoiceGroup', () => {
  const radio = (name: string) => screen.getByRole<HTMLButtonElement>('radio', { name });
  const key = (element: HTMLElement, name: string) => fireEvent.keyDown(element, { key: name });

  test('is a named radio group with one checked radio', () => {
    render(<ChoiceHarness />);
    const group = screen.getByRole('radiogroup', { name: 'Strategy' });
    expect(within(group).getAllByRole('radio')).toHaveLength(4);
    expect(radio('Alpha').getAttribute('aria-checked')).toBe('true');
    expect(radio('Beta second').getAttribute('aria-checked')).toBe('false');
  });

  test('has one tab stop: the checked radio', () => {
    render(<ChoiceHarness />);
    expect(radio('Alpha').tabIndex).toBe(0);
    expect(radio('Beta second').tabIndex).toBe(-1);
    expect(radio('Delta').tabIndex).toBe(-1);
  });

  test('every radio is a tab stop while nothing is chosen', () => {
    render(<ChoiceHarness initial={null} />);
    expect(radio('Alpha').tabIndex).toBe(0);
    expect(radio('Beta second').tabIndex).toBe(0);
    expect(radio('Alpha').getAttribute('aria-checked')).toBe('false');
  });

  test('a click selects', () => {
    render(<ChoiceHarness />);
    fireEvent.click(radio('Beta second'));
    expect(screen.getByRole('status').textContent).toBe('b');
    expect(radio('Beta second').getAttribute('aria-checked')).toBe('true');
    expect(radio('Beta second').tabIndex).toBe(0);
    expect(radio('Alpha').tabIndex).toBe(-1);
  });

  test('arrow keys move focus and selection, skipping the disabled radio and wrapping', () => {
    render(<ChoiceHarness />);
    radio('Alpha').focus();
    key(radio('Alpha'), 'ArrowRight');
    expect(document.activeElement).toBe(radio('Beta second'));
    expect(screen.getByRole('status').textContent).toBe('b');
    key(radio('Beta second'), 'ArrowDown');
    expect(document.activeElement).toBe(radio('Delta'));
    expect(screen.getByRole('status').textContent).toBe('d');
    key(radio('Delta'), 'ArrowRight');
    expect(document.activeElement).toBe(radio('Alpha'));
    expect(screen.getByRole('status').textContent).toBe('a');
    key(radio('Alpha'), 'ArrowLeft');
    expect(document.activeElement).toBe(radio('Delta'));
    key(radio('Delta'), 'ArrowUp');
    expect(document.activeElement).toBe(radio('Beta second'));
    expect(screen.getByRole('status').textContent).toBe('b');
  });

  test('Home and End jump to the ends', () => {
    render(<ChoiceHarness initial="b" />);
    radio('Beta second').focus();
    key(radio('Beta second'), 'End');
    expect(document.activeElement).toBe(radio('Delta'));
    expect(screen.getByRole('status').textContent).toBe('d');
    key(radio('Delta'), 'Home');
    expect(document.activeElement).toBe(radio('Alpha'));
    expect(screen.getByRole('status').textContent).toBe('a');
  });

  test('other keys are left alone', () => {
    render(<ChoiceHarness />);
    radio('Alpha').focus();
    const notPrevented = key(radio('Alpha'), 'Tab');
    expect(notPrevented).toBe(true);
    expect(screen.getByRole('status').textContent).toBe('a');
  });

  test('a disabled group cannot be changed', () => {
    const onChange = vi.fn();
    render(
      <ChoiceGroup label="Strategy" value="a" onChange={onChange} disabled>
        <ChoiceCard value="a" title="Alpha" />
        <ChoiceCard value="b" title="Beta" />
      </ChoiceGroup>,
    );
    expect(screen.getByRole('radiogroup').getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(radio('Beta'));
    expect(onChange).not.toHaveBeenCalled();
  });

  test('the option already in effect is tagged and cannot be chosen', () => {
    const onChange = vi.fn();
    render(
      <ChoiceGroup label="Strategy" value="a" onChange={onChange}>
        <ChoiceCard value="a" title="Alpha" />
        <ChoiceCard value="b" title="Beta" current />
      </ChoiceGroup>,
    );
    const current = screen.getByRole<HTMLButtonElement>('radio', { name: /Beta/ });
    expect(current.textContent).toContain('Current');
    expect(current.disabled).toBe(true);
    fireEvent.click(current);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('ChoiceCard on its own', () => {
  test('is a toggle button with aria-pressed', () => {
    const onSelect = vi.fn();
    const { rerender } = render(<ChoiceCard title="TrailingRange" onSelect={onSelect} />);
    const card = screen.getByRole('button', { name: 'TrailingRange' });
    expect(card.getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByRole('radio')).toBeNull();
    fireEvent.click(card);
    expect(onSelect).toHaveBeenCalledTimes(1);
    rerender(<ChoiceCard title="TrailingRange" selected onSelect={onSelect} />);
    expect(card.getAttribute('aria-pressed')).toBe('true');
  });
});

describe('Slider', () => {
  test('is a labelled native range input with its limits', () => {
    render(<SliderHarness />);
    const input = screen.getByLabelText<HTMLInputElement>('Moves per day');
    expect(input.type).toBe('range');
    expect(input.min).toBe('0');
    expect(input.max).toBe('24');
    expect(input.step).toBe('1');
    expect(input.value).toBe('4');
  });

  test('shows and reads out the formatted value, and follows changes', () => {
    render(<SliderHarness />);
    const input = screen.getByLabelText<HTMLInputElement>('Moves per day');
    expect(input.getAttribute('aria-valuetext')).toBe('4 per UTC day');
    expect(screen.getByText('4 per UTC day')).toBeTruthy();
    fireEvent.change(input, { target: { value: '9' } });
    expect(input.value).toBe('9');
    expect(input.getAttribute('aria-valuetext')).toBe('9 per UTC day');
    expect(screen.getByText('9 per UTC day')).toBeTruthy();
  });

  test('hands a number to onChange', () => {
    const onChange = vi.fn();
    render(<Slider label="Width" min={0} max={100} step={10} value={20} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Width'), { target: { value: '70' } });
    expect(onChange).toHaveBeenCalledWith(70);
    expect(screen.getByLabelText('Width').getAttribute('aria-valuetext')).toBe('20');
  });

  test('describes itself with the contract term, or with the error', () => {
    const { rerender } = render(<SliderHarness />);
    const input = screen.getByLabelText('Moves per day');
    const noteId = input.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(noteId)?.textContent).toBe('maxMovesPerDay');
    rerender(
      <Slider
        label="Moves per day"
        min={0}
        max={24}
        value={0}
        onChange={() => undefined}
        error="Pick at least 1."
      />,
    );
    const invalid = screen.getByLabelText('Moves per day');
    expect(invalid.getAttribute('aria-invalid')).toBe('true');
    expect(
      document.getElementById(invalid.getAttribute('aria-describedby') ?? '')?.textContent,
    ).toBe('Pick at least 1.');
  });
});

describe('Button', () => {
  test('while busy it keeps focus, says so and ignores clicks', () => {
    const onClick = vi.fn();
    render(
      <Button variant="strong" busy busyLabel="Waiting for wallet" onClick={onClick}>
        Claim
      </Button>,
    );
    const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Waiting for wallet' });
    expect(button.disabled).toBe(false);
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  test('a disabled reason disables the button and replaces the label', () => {
    render(<Button disabledReason="Nothing to claim">Claim</Button>);
    const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Nothing to claim' });
    expect(button.disabled).toBe(true);
  });

  test('is type="button" unless told otherwise, and passes clicks on', () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Go</Button>);
    const button = screen.getByRole('button', { name: 'Go' });
    expect(button.getAttribute('type')).toBe('button');
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  test('with href it is a link, and a blocked link loses its href', () => {
    const { rerender } = render(<Button href="/compare">Compare</Button>);
    const link = screen.getByRole('link', { name: 'Compare' });
    expect(link.tagName).toBe('A');
    expect(link.getAttribute('href')).toBe('/compare');
    rerender(
      <Button href="/compare" disabled>
        Compare
      </Button>,
    );
    const blocked = screen.getByRole('link', { name: 'Compare' });
    expect(blocked.hasAttribute('href')).toBe(false);
    expect(blocked.getAttribute('aria-disabled')).toBe('true');
  });
});

describe('Field', () => {
  test('ties the label, the unit and the contract term to the input', () => {
    render(<Field label="Widest range" unit="ticks" term="maxWidth" defaultValue="480" />);
    const input = screen.getByLabelText<HTMLInputElement>('Widest range');
    expect(input.value).toBe('480');
    expect(input.getAttribute('aria-invalid')).toBeNull();
    expect(document.getElementById(input.getAttribute('aria-describedby') ?? '')?.textContent).toBe(
      'maxWidth',
    );
  });

  test('an error marks the input invalid and becomes its description', () => {
    render(
      <Field
        label="Widest range"
        term="maxWidth"
        defaultValue="60"
        error="Must be at least the narrowest range."
      />,
    );
    const input = screen.getByLabelText('Widest range');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(input.getAttribute('aria-describedby') ?? '')?.textContent).toBe(
      'Must be at least the narrowest range.',
    );
  });

  test('passes native input events through', () => {
    const onChange = vi.fn();
    render(<Field label="Amount" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '12' } });
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

describe('small helpers', () => {
  test('cn joins and skips falsy parts', () => {
    expect(cn('a', false, null, undefined, '', 'b')).toBe('a b');
    expect(cn()).toBe('');
  });

  test('tokenPairLetters picks the first letters that differ', () => {
    expect(tokenPairLetters('LUSD', 'LETH')).toEqual(['U', 'E']);
    expect(tokenPairLetters('usdc', 'weth')).toEqual(['U', 'W']);
    expect(tokenPairLetters('ETH', 'ETHX')).toEqual(['E', 'E']);
    expect(tokenPairLetters('', '')).toEqual(['?', '?']);
  });

  test('shortenAddress keeps both ends', () => {
    const address = `0x${'ab'.repeat(20)}`;
    expect(shortenAddress(address)).toBe('0xabab…abab');
    expect(shortenAddress('0x1234')).toBe('0x1234');
    expect(shortenAddress(address, 4, 2)).toBe('0xab…ab');
  });

  test('trendOf reads the sign of numbers and bigints', () => {
    expect(trendOf(3)).toBe('up');
    expect(trendOf(-0.5)).toBe('down');
    expect(trendOf(0)).toBe('flat');
    expect(trendOf(BigInt(-7))).toBe('down');
    expect(trendOf(BigInt(0))).toBe('flat');
  });
});

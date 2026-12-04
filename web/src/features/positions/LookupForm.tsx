import { Search } from 'lucide-react';
import { type FormEvent, useRef, useState } from 'react';
import { pinPosition } from '../../state';
import { Button, Field } from '../../ui';
import { parseLookup } from './positionView';

export interface LookupFormProps {
  /** `pinScopeOf(manifest)`: the pins belong to one network and one hook. */
  scope: string;
}

/** "Find a position by number": pins that position to the top of the list. */
export function LookupForm({ scope }: LookupFormProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    const result = parseLookup(input);
    if (!result.ok) {
      setError(result.message);
      inputRef.current?.focus();
      return;
    }
    setError(null);
    pinPosition(scope, result.id);
    setInput('');
  }

  return (
    <search>
      <form noValidate onSubmit={submit} className="flex items-start gap-2">
        <Field
          ref={inputRef}
          label="Find a position by number"
          type="text"
          inputMode="numeric"
          pattern="\d+"
          enterKeyHint="search"
          autoComplete="off"
          placeholder="For example 1"
          value={input}
          error={error ?? undefined}
          onChange={(event) => {
            setInput(event.target.value);
            setError(null);
          }}
          className="w-45"
        />
        {/* Pushed down by the label's line and its gap, so it sits beside the input. */}
        <Button
          type="submit"
          variant="outline"
          iconStart={<Search size={16} strokeWidth={2.2} aria-hidden="true" />}
          className="mt-6.5"
        >
          Look up
        </Button>
      </form>
    </search>
  );
}

import { useState } from 'react';
import { Field, type FieldProps } from '../../ui';

export interface NumberFieldProps extends Omit<FieldProps, 'value' | 'onChange' | 'type'> {
  value: number;
  onValue: (value: number) => void;
  /** Text typed to the number stored. Default `Number`: a cleared field is 0, as in the old form. */
  toNumber?: (text: string) => number;
  /** The number stored to the text shown. Default `String`. */
  toText?: (value: number) => string;
}

/**
 * A number input over a number in the form. It keeps what was typed as text, so a half-typed
 * value ("-", "52.") is not rewritten under the caret, and follows the form when the value
 * changes from outside (a preset, a hand-off from Compare).
 */
export function NumberField({
  value,
  onValue,
  toNumber = Number,
  toText = String,
  ...field
}: NumberFieldProps) {
  const [text, setText] = useState(() => toText(value));
  if (!Object.is(toNumber(text), value) && !(toNumber(text) === 0 && value === 0)) {
    setText(toText(value));
  }

  return (
    <Field
      {...field}
      type="number"
      value={text}
      onChange={(event) => {
        setText(event.target.value);
        onValue(toNumber(event.target.value));
      }}
    />
  );
}

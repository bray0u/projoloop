import { useId, useRef } from 'react';

export function TextBoxField({
  label,
  value,
  maxLength,
  onCommit,
}: {
  label: string;
  value: string;
  maxLength: number;
  onCommit: (value: string, gesture: object) => void;
}) {
  const id = useId();
  const gesture = useRef<object | undefined>(undefined);
  return (
    <div className="field field-tall">
      <label htmlFor={id}>{label}</label>
      <textarea
        id={id}
        className="text-box"
        rows={3}
        maxLength={maxLength}
        value={value}
        onChange={(event) => {
          gesture.current ??= {};
          onCommit(event.target.value, gesture.current);
        }}
        onBlur={() => {
          gesture.current = undefined;
        }}
      />
    </div>
  );
}

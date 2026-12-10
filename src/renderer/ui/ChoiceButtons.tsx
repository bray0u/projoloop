import { useId, type ReactNode } from 'react';
import { moveFocus } from './roving';

function ChoiceButton({
  chosen,
  stop,
  fullName,
  tip,
  unavailableBecause,
  onChoose,
  children,
}: {
  chosen: boolean;
  stop: boolean;
  fullName: string | undefined;
  tip: string | undefined;
  unavailableBecause: string | undefined;
  onChoose: () => void;
  children: ReactNode;
}) {
  const unavailable = unavailableBecause !== undefined;
  return (
    <button
      type="button"
      tabIndex={stop ? 0 : -1}
      aria-pressed={chosen}
      aria-label={fullName}
      data-tip={fullName ?? tip}
      aria-disabled={unavailable}
      aria-describedby={unavailableBecause}
      onClick={() => {
        if (!unavailable && !chosen) onChoose();
      }}
    >
      {children}
    </button>
  );
}

function tabStop<Choice extends string>(
  value: Choice | undefined,
  choices: readonly Choice[],
): Choice | undefined {
  return value !== undefined && choices.includes(value) ? value : choices[0];
}

export function ChoiceButtons<Choice extends string>({
  label,
  bare = false,
  value,
  choices,
  name,
  fullName,
  tip,
  unavailableBecause,
  unavailable,
  describedBy,
  onChange,
}: {
  label: string;
  bare?: boolean;
  value: Choice | undefined;
  choices: readonly Choice[];
  name: (choice: Choice) => ReactNode;
  fullName?: (choice: Choice) => string | undefined;
  tip?: (choice: Choice) => string | undefined;
  unavailableBecause?: string | undefined;
  unavailable?: ((choice: Choice) => string | undefined) | undefined;
  describedBy?: string | undefined;
  onChange: (choice: Choice) => void;
}) {
  const labelId = useId();
  const stop = tabStop(value, choices);
  const group = (
    <div
      role="group"
      aria-label={bare ? label : undefined}
      aria-labelledby={bare ? undefined : labelId}
      aria-describedby={describedBy}
      className="choice-buttons button-group"
      onKeyDown={(event) => {
        if (moveFocus(event, 'button')) event.preventDefault();
      }}
    >
      <div className="button-slab">
        {choices.map((choice) => (
          <ChoiceButton
            key={choice}
            chosen={choice === value}
            stop={choice === stop}
            fullName={fullName?.(choice)}
            tip={tip?.(choice)}
            unavailableBecause={unavailableBecause ?? unavailable?.(choice)}
            onChoose={() => {
              onChange(choice);
            }}
          >
            {name(choice)}
          </ChoiceButton>
        ))}
      </div>
    </div>
  );
  if (bare) return group;
  return (
    <div className="choice-row">
      <span id={labelId} className="choice-label">
        {label}
      </span>
      {group}
    </div>
  );
}

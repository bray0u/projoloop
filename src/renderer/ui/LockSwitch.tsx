import type { ReactNode } from 'react';
import { LockIcon } from './icons';
import { moveFocus } from './roving';
import { useTwoClick } from './two-click';

function Part({
  locked,
  chosen,
  stop,
  ask,
  onPick,
  children,
}: {
  locked: boolean;
  chosen: boolean;
  stop: boolean;
  ask: string;
  onPick: () => void;
  children: ReactNode;
}) {
  const confirm = useTwoClick(locked, () => {
    if (locked || !chosen) onPick();
  });
  return (
    <button
      type="button"
      tabIndex={stop ? 0 : -1}
      aria-pressed={!locked && chosen}
      className={confirm.armed ? 'asking' : undefined}
      {...confirm.handlers}
    >
      {confirm.armed ? ask : children}
    </button>
  );
}

export function LockSwitch<Choice extends string>({
  label,
  locked,
  lockName,
  ask,
  value,
  choices,
  name,
  onLock,
  onUnlock,
  onChange,
}: {
  label: string;
  locked: boolean;
  lockName: string;
  ask: string;
  value: Choice;
  choices: readonly Choice[];
  name: (choice: Choice) => ReactNode;
  onLock: () => void;
  onUnlock: (choice: Choice) => void;
  onChange: (choice: Choice) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="choice-buttons button-group"
      onKeyDown={(event) => {
        if (moveFocus(event, 'button')) event.preventDefault();
      }}
    >
      <div className="button-slab">
        <button
          type="button"
          tabIndex={locked ? 0 : -1}
          aria-pressed={locked}
          aria-label={lockName}
          data-tip={lockName}
          onClick={() => {
            if (!locked) onLock();
          }}
        >
          <LockIcon />
        </button>
        {choices.map((choice) => (
          <Part
            key={choice}
            locked={locked}
            chosen={choice === value}
            stop={!locked && choice === value}
            ask={ask}
            onPick={() => {
              if (locked) onUnlock(choice);
              else onChange(choice);
            }}
          >
            {name(choice)}
          </Part>
        ))}
      </div>
    </div>
  );
}

import { useId, useState, type ReactNode } from 'react';
import { text } from '../../domain/strings';
import { ConfirmIcon } from './icons';
import { moveFocus } from './roving';
import { useTwoClick } from './two-click';

export interface GroupAction {
  label: string;
  id?: string;
  icon?: ReactNode;
  danger?: boolean;
  asksFirst?: boolean;
  unavailable?: string | undefined;
  lit?: boolean;
  pressed?: boolean;
  done?: boolean;
  add?: boolean;
  words?: string;
  lead?: { icon: ReactNode; tip: string };
  onShow?: () => void;
  onRun: () => void;
}

function face(item: GroupAction) {
  if (item.lead)
    return {
      content: (
        <>
          {item.lead.icon}
          {item.label}
        </>
      ),
      name: undefined,
      tip: item.lead.tip,
    };
  const signed = item.icon !== undefined;
  const why = item.unavailable;
  const tip = why === undefined ? item.label : `${item.label}: ${why}`;
  return {
    content: signed ? item.icon : (item.words ?? item.label),
    name: signed || item.words !== undefined ? item.label : undefined,
    tip: signed || why !== undefined ? tip : undefined,
  };
}

function armedFace(item: GroupAction) {
  const signed = item.icon !== undefined;
  return {
    content: signed ? <ConfirmIcon /> : text('delete.armed.word'),
    name: text('delete.armed'),
    tip: text('delete.armed'),
  };
}

function tone(item: GroupAction, armed: boolean): string | undefined {
  if (item.done) return 'done';
  if (item.add) return 'add';
  if (!item.danger) return item.lit ? 'lit' : undefined;
  return armed ? 'danger armed' : 'danger';
}

function GroupButton({
  item,
  stop,
  onFocus,
}: {
  item: GroupAction;
  stop: boolean;
  onFocus: () => void;
}) {
  const reason = useId();
  const why = item.unavailable;
  const unavailable = why !== undefined;
  const twoClick = item.danger === true && !item.asksFirst && !unavailable;
  const confirm = useTwoClick(twoClick, () => {
    if (!unavailable) item.onRun();
  });
  const { content, name, tip } = confirm.armed ? armedFace(item) : face(item);
  return (
    <>
      <button
        type="button"
        className={tone(item, confirm.armed)}
        tabIndex={stop ? 0 : -1}
        aria-label={name}
        data-tip={tip}
        aria-pressed={item.pressed}
        aria-disabled={unavailable}
        aria-describedby={unavailable ? reason : undefined}
        onMouseEnter={item.onShow}
        onFocus={() => {
          onFocus();
          item.onShow?.();
        }}
        {...confirm.handlers}
      >
        {content}
      </button>
      {unavailable && (
        <span className="visually-hidden" id={reason}>
          {why}
        </span>
      )}
    </>
  );
}

export function ButtonGroup({
  label,
  items,
  className,
  wraps = false,
}: {
  label: string;
  items: readonly GroupAction[];
  className?: string;
  wraps?: boolean;
}) {
  const [focused, setFocused] = useState(0);
  const stop = Math.min(focused, items.length - 1);
  return (
    <div
      className={['button-group', wraps && 'wraps', className]
        .filter(Boolean)
        .join(' ')}
      role="group"
      aria-label={label}
      onKeyDown={(event) => {
        if (moveFocus(event, 'button')) event.preventDefault();
      }}
    >
      <div className="button-slab">
        {items.map((item, index) => (
          <GroupButton
            key={item.id ?? item.label}
            item={item}
            stop={index === stop}
            onFocus={() => {
              setFocused(index);
            }}
          />
        ))}
      </div>
    </div>
  );
}

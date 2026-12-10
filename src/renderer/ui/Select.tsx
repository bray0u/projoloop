import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { ConfirmIcon, DropIcon } from './icons';
import { moveFocus } from './roving';
import { ctrlHeld } from './binds';

export interface SelectChoice {
  value: string;
  name: string;
  disabled?: boolean | undefined;
  tip?: string | undefined;
  picture?: ReactNode;
  apart?: boolean;
}

export interface SelectProps {
  value: string;
  choices: readonly SelectChoice[];
  first?: { name: string; disabled?: boolean } | undefined;
  onChange: (value: string) => void;
  disabled?: boolean | undefined;
  id?: string | undefined;
  label?: string | undefined;
  className?: string | undefined;
  picker?: (() => void) | undefined;
  onShow?: ((value: string | undefined) => void) | undefined;
  repick?: boolean | undefined;
}

const LINES = '[role=option]:not([aria-disabled=true])';

const EDGE = 8;

const ENOUGH = 160;

export function placeOf(
  box: { top: number; bottom: number; left: number; width: number },
  windowHeight: number,
): CSSProperties {
  const below = windowHeight - box.bottom - EDGE;
  const above = box.top - EDGE;
  const side = { position: 'fixed', left: box.left, width: box.width } as const;
  return below < ENOUGH && above > below
    ? { ...side, bottom: windowHeight - box.top, maxHeight: above }
    : { ...side, top: box.bottom, maxHeight: below };
}

export function lineStarting(
  names: readonly string[],
  from: number,
  letter: string,
): number | undefined {
  const wanted = letter.toLowerCase();
  const order = names.map((_, index) => (from + 1 + index) % names.length);
  return order.find((index) => names[index]?.toLowerCase().startsWith(wanted));
}

const typed = (event: KeyboardEvent) =>
  event.key.length === 1 &&
  event.key !== ' ' &&
  !ctrlHeld(event) &&
  !event.altKey;

function jumpTo(event: KeyboardEvent<HTMLElement>): void {
  const lines = [...event.currentTarget.querySelectorAll<HTMLElement>(LINES)];
  const next = lineStarting(
    lines.map((line) => line.textContent),
    lines.indexOf(event.target as HTMLElement),
    event.key,
  );
  if (next !== undefined) lines[next]?.focus();
}

export function openListKey(
  event: KeyboardEvent<HTMLDivElement>,
  close: () => void,
): void {
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    close();
  } else if (moveFocus(event, LINES)) {
    event.preventDefault();
  } else if (typed(event)) {
    jumpTo(event);
  }
}

function OpenLine({
  line,
  chosen,
  onChoose,
  onShow,
}: {
  line: SelectChoice;
  chosen: boolean;
  onChoose: (value: string) => void;
  onShow: ((value: string) => void) | undefined;
}) {
  const show = () => onShow?.(line.value);
  return (
    <li
      role="none"
      className={line.apart === true ? 'select-apart' : undefined}
    >
      <button
        type="button"
        role="option"
        aria-selected={chosen}
        data-value={line.value}
        aria-disabled={line.disabled === true}
        data-tip={line.tip}
        tabIndex={-1}
        onClick={() => {
          if (line.disabled !== true) onChoose(line.value);
        }}
        onMouseEnter={show}
        onFocus={show}
      >
        {line.picture}
        <span className="select-name">{line.name}</span>
        {chosen && <ConfirmIcon />}
      </button>
    </li>
  );
}

export function OpenList({
  labelledBy,
  label,
  lines,
  value,
  style,
  onChoose,
  onShow,
}: {
  labelledBy: string | undefined;
  label: string | undefined;
  lines: readonly SelectChoice[];
  value: string;
  onShow: ((value: string) => void) | undefined;
  style?: CSSProperties | undefined;
  onChoose: (value: string) => void;
}) {
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const options = list.current;
    (
      options?.querySelector<HTMLElement>(`${LINES}[aria-selected=true]`) ??
      options?.querySelector<HTMLElement>(LINES)
    )?.focus();
  }, []);
  return (
    <ul
      ref={list}
      className="select-list"
      role="listbox"
      aria-label={label}
      aria-labelledby={labelledBy}
      style={style}
    >
      {lines.map((line) => (
        <OpenLine
          key={line.value}
          line={line}
          chosen={line.value === value}
          onChoose={onChoose}
          onShow={onShow}
        />
      ))}
    </ul>
  );
}

function useClosedTold(
  open: boolean,
  onShow: ((value: string | undefined) => void) | undefined,
): void {
  useEffect(() => {
    if (!open) onShow?.(undefined);
  }, [open, onShow]);
}

function useCloseOnMove(
  open: boolean,
  box: RefObject<HTMLElement | null>,
  close: () => void,
): void {
  useEffect(() => {
    if (!open) return;
    const place = () => {
      const rect = box.current?.getBoundingClientRect();
      return rect && `${String(rect.top)} ${String(rect.left)}`;
    };
    const opened = place();
    const scrolled = (event: Event) => {
      const holds =
        event.target instanceof Node && event.target.contains(box.current);
      if (holds && place() !== opened) close();
    };
    window.addEventListener('scroll', scrolled, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', scrolled, true);
      window.removeEventListener('resize', close);
    };
  }, [open, box, close]);
}

const selectClass = (own: string | undefined) =>
  own === undefined ? 'select' : `select ${own}`;

function linesOf(
  first: SelectProps['first'],
  choices: readonly SelectChoice[],
): readonly SelectChoice[] {
  return first
    ? [{ value: '', name: first.name, disabled: first.disabled }, ...choices]
    : choices;
}

function SelectBox({
  boxRef,
  id,
  label,
  open,
  value,
  chosen,
  disabled,
  picker,
  onOpen,
}: {
  boxRef: React.RefObject<HTMLButtonElement | null>;
  id: string;
  label: string | undefined;
  open: boolean;
  value: string;
  chosen: SelectChoice | undefined;
  disabled: boolean | undefined;
  picker: SelectProps['picker'];
  onOpen: (open: boolean) => void;
}) {
  return (
    <button
      type="button"
      ref={boxRef}
      id={id}
      role="combobox"
      className="select-box"
      aria-label={label}
      aria-haspopup={picker ? 'dialog' : 'listbox'}
      aria-expanded={open}
      value={value}
      disabled={disabled}
      onClick={() => {
        (picker ?? onOpen)(!open);
      }}
      onKeyDown={(event) => {
        if (open || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp'))
          return;
        event.preventDefault();
        (picker ?? onOpen)(true);
      }}
    >
      {chosen?.picture}
      <span className="select-name">{chosen?.name}</span>
      <DropIcon />
    </button>
  );
}

function pickTeller(
  value: string,
  repick: boolean | undefined,
  onChange: (value: string) => void,
): (picked: string) => void {
  return (picked) => {
    if (repick === true || picked !== value) onChange(picked);
  };
}

export function Select({
  value,
  choices,
  first,
  onChange,
  disabled,
  id,
  label,
  className,
  picker,
  onShow,
  repick,
}: SelectProps) {
  const [open, setOpen] = useState(false);
  useClosedTold(open, onShow);
  const box = useRef<HTMLButtonElement>(null);
  const ownId = useId();
  const boxId = id ?? ownId;
  const lines = linesOf(first, choices);
  const shut = useCallback(() => {
    setOpen(false);
  }, []);
  useCloseOnMove(open, box, shut);
  const close = () => {
    setOpen(false);
    box.current?.focus();
  };
  const tell = pickTeller(value, repick, onChange);
  return (
    <div
      className={selectClass(className)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (open) openListKey(event, close);
      }}
    >
      <SelectBox
        boxRef={box}
        id={boxId}
        label={label}
        open={open}
        value={value}
        chosen={lines.find((line) => line.value === value)}
        disabled={disabled}
        picker={picker}
        onOpen={setOpen}
      />
      {open && box.current && (
        <OpenList
          label={label}
          labelledBy={label === undefined ? boxId : undefined}
          lines={lines}
          value={value}
          onShow={onShow}
          style={placeOf(
            box.current.getBoundingClientRect(),
            window.innerHeight,
          )}
          onChoose={(picked) => {
            close();
            tell(picked);
          }}
        />
      )}
    </div>
  );
}

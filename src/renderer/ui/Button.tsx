import {
  createContext,
  useContext,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react';
import { text } from '../../domain/strings';
import { useTwoClick } from './two-click';

export type ButtonTone = 'primary' | 'normal' | 'quiet' | 'link' | 'danger';

export type ButtonRecess = 'lone' | 'row' | 'none';

export interface ButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'type'
> {
  tone?: ButtonTone;
  recess?: ButtonRecess;
  size?: 'large' | 'tabline' | undefined;
  ref?: React.Ref<HTMLButtonElement> | undefined;
}

const InRows = createContext(false);

export function RowButtons({ children }: { children: ReactNode }) {
  return <InRows value={true}>{children}</InRows>;
}

export function WholeButtons({ children }: { children: ReactNode }) {
  return <InRows value={false}>{children}</InRows>;
}

function recessOf(
  tone: ButtonTone,
  asked: ButtonRecess | undefined,
  inRows: boolean,
): ButtonRecess {
  if (asked !== undefined) return asked;
  if (tone === 'quiet' || tone === 'link') return 'none';
  return inRows ? 'row' : 'lone';
}

export function Button({
  tone = 'normal',
  recess: asked,
  size,
  className,
  ref,
  children,
  ...rest
}: ButtonProps) {
  const recess = recessOf(tone, asked, useContext(InRows));
  const sunk = recess === 'none' ? undefined : `recessed recess-${recess}`;
  const sized = size && `btn-${size}`;
  const classes = ['btn', `btn-${tone}`, sunk, sized, className]
    .filter(Boolean)
    .join(' ');
  return (
    <button type="button" ref={ref} className={classes} {...rest}>
      {sunk === undefined ? (
        children
      ) : (
        <span className="btn-face">{children}</span>
      )}
    </button>
  );
}

export interface ActionProps {
  label: string;
  unavailableBecause: string | undefined;
  onRun: () => void;
  twoClick?: boolean;
}

export function Action({
  label,
  unavailableBecause,
  onRun,
  twoClick = false,
}: ActionProps) {
  const unavailable = unavailableBecause !== undefined;
  const confirm = useTwoClick(twoClick && !unavailable, () => {
    if (!unavailable) onRun();
  });
  return (
    <Button
      className={twoClickClass(twoClick, confirm.armed)}
      aria-disabled={unavailable}
      aria-describedby={unavailableBecause}
      {...confirm.handlers}
    >
      {twoClick ? <TwoWords label={label} armed={confirm.armed} /> : label}
    </Button>
  );
}

function twoClickClass(twoClick: boolean, armed: boolean): string | undefined {
  if (!twoClick) return undefined;
  return armed ? 'two-click armed' : 'two-click';
}

export function TwoWords({ label, armed }: { label: string; armed: boolean }) {
  return (
    <>
      <span aria-hidden={armed}>{label}</span>
      <span aria-hidden={!armed}>{text('delete.armed.word')}</span>
    </>
  );
}

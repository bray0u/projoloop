import {
  forwardRef,
  type ButtonHTMLAttributes,
  type ReactNode,
  type WheelEventHandler,
} from 'react';
import { moveFocus } from './roving';
import { AddIcon } from './icons';

export type TabSize = 'large' | 'small';

type ButtonProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'type' | 'role' | 'tabIndex' | 'aria-selected' | 'onClick'
>;

export interface TabProps extends ButtonProps {
  selected: boolean;
  onSelect: () => void;
  children: ReactNode;
}

export const Tab = forwardRef<HTMLButtonElement, TabProps>(function Tab(
  { selected, onSelect, className, children, ...rest },
  ref,
) {
  return (
    <button
      {...rest}
      ref={ref}
      type="button"
      role="tab"
      className={className ? `tab ${className}` : 'tab'}
      aria-selected={selected}
      tabIndex={selected ? 0 : -1}
      onClick={() => {
        if (!selected) onSelect();
      }}
    >
      {children}
    </button>
  );
});

export function AddTab({
  label,
  ...rest
}: { label: string } & Omit<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  'aria-label' | 'type' | 'className'
>) {
  return (
    <button
      {...rest}
      type="button"
      className="tab tab-add"
      aria-label={label}
      data-tip={label}
    >
      <AddIcon />
    </button>
  );
}

export function TabList({
  label,
  size,
  after,
  onWheel,
  children,
}: {
  label: string;
  size: TabSize;
  after?: ReactNode;
  onWheel?: WheelEventHandler<HTMLDivElement>;
  children: ReactNode;
}) {
  return (
    <div className={`tabs tabs-${size}`}>
      <div
        role="tablist"
        aria-label={label}
        className="tab-list"
        onWheel={onWheel}
        onKeyDown={(event) => {
          if (moveFocus(event, '[role="tab"]')) event.preventDefault();
        }}
      >
        {children}
      </div>
      {after}
    </div>
  );
}

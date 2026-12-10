import type { ReactNode } from 'react';
import { Button } from './Button';

export function Collapsible({
  title,
  line,
  open,
  onToggle,
  className,
  aside,
  children,
}: {
  title: string;
  line?: ReactNode;
  open: boolean;
  onToggle: () => void;
  className?: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  const toggle = (
    <Button
      tone="quiet"
      className="collapsible-line"
      aria-expanded={open}
      onClick={onToggle}
    >
      <span>{line ?? title}</span>
      <span aria-hidden="true">{open ? '▾' : '▸'}</span>
    </Button>
  );
  return (
    <section
      aria-label={title}
      className={['section', 'collapsible', className]
        .filter(Boolean)
        .join(' ')}
    >
      {aside === undefined ? (
        toggle
      ) : (
        <div className="collapsible-head">
          {toggle}
          {aside}
        </div>
      )}
      {open && children}
    </section>
  );
}

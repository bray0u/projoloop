import type { HTMLAttributes } from 'react';

export function Hint({
  className,
  warns = false,
  children,
  ...rest
}: HTMLAttributes<HTMLParagraphElement> & { warns?: boolean }) {
  const look = ['hint', warns && 'warns', className].filter(Boolean).join(' ');
  return (
    <p className={look} {...rest}>
      {children}
    </p>
  );
}

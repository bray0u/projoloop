import { Button, type ButtonProps } from './Button';
import { useRowIconClass, type LiveSource } from './live-reading';

export function RowIcon({
  source,
  set,
  ...button
}: Omit<ButtonProps, 'tone' | 'className'> & {
  source: LiveSource;
  set: boolean;
}) {
  return (
    <Button tone="quiet" className={useRowIconClass(source, set)} {...button} />
  );
}

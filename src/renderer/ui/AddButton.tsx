import { Button, type ButtonProps } from './Button';

export interface AddButtonProps extends Omit<ButtonProps, 'tone' | 'recess'> {
  under?: boolean;
}

const classes = (...names: (string | undefined)[]) =>
  names.filter(Boolean).join(' ');

export function AddButton({
  under = false,
  className,
  ...rest
}: AddButtonProps) {
  return under ? (
    <Button
      tone="quiet"
      className={classes('add add-under', className)}
      {...rest}
    />
  ) : (
    <Button className={classes('add', className)} {...rest} />
  );
}

import type { ButtonHTMLAttributes, HTMLAttributes, Ref } from 'react';

type Shared = {
  tip?: string | undefined;
  className?: string | undefined;
};

export type GripProps =
  | (Shared & {
      label: string;
      ref?: Ref<HTMLButtonElement> | undefined;
    } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'aria-label'>)
  | (Shared & { label?: undefined } & HTMLAttributes<HTMLSpanElement>);

const classes = (className: string | undefined) =>
  className ? `grip ${className}` : 'grip';

export function Grip(props: GripProps) {
  if (props.label === undefined) {
    const { tip, className, ...rest } = props;
    return (
      <span
        {...rest}
        className={classes(className)}
        aria-hidden="true"
        data-tip={tip}
      >
        ⋮⋮
      </span>
    );
  }
  const { tip, className, label, ...rest } = props;
  return (
    <button
      type="button"
      className={classes(className)}
      aria-label={label}
      data-tip={tip}
      {...rest}
    >
      <span aria-hidden="true">⋮⋮</span>
    </button>
  );
}

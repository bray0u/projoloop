import type { HTMLAttributes, Ref } from 'react';

export interface RegionHeadingProps extends HTMLAttributes<HTMLHeadingElement> {
  level?: 2 | 3 | 4 | 5;
  ref?: Ref<HTMLHeadingElement> | undefined;
}

export function RegionHeading({
  level = 3,
  className,
  children,
  ...rest
}: RegionHeadingProps) {
  const Tag = `h${String(level)}` as 'h2' | 'h3' | 'h4' | 'h5';
  return (
    <Tag
      className={className ? `region-heading ${className}` : 'region-heading'}
      {...rest}
    >
      {children}
    </Tag>
  );
}

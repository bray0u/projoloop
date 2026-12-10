import type { ReactNode } from 'react';
import { RowButtons } from './Button';
import { ButtonGroup, type GroupAction } from './ButtonGroup';
import { RegionHeading } from './RegionHeading';

export interface HeadMenu {
  label: string;
  items: readonly GroupAction[];
}

export function PanelHead({
  title,
  menu,
  id,
  children,
}: {
  title: string;
  menu?: HeadMenu | undefined;
  id?: string | undefined;
  children?: ReactNode;
}) {
  return (
    <div className="panel-head">
      <RegionHeading level={2} id={id}>
        {title}
      </RegionHeading>
      <RowButtons>
        {menu && <ButtonGroup label={menu.label} items={menu.items} />}
        {children}
      </RowButtons>
    </div>
  );
}

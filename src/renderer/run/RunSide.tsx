import type { ReactNode } from 'react';
import { text } from '../../domain/strings';
import { Tab, TabList } from '../ui/Tabs';

export type SideTab = 'show' | 'health';

export interface SideTabSpec {
  id: SideTab;
  icon: ReactNode;
  mark?: ReactNode;
  fullName?: string | undefined;
  content: () => ReactNode;
}

export function RunSide({
  tabs,
  open,
  onOpen,
  before,
  after,
}: {
  tabs: readonly SideTabSpec[];
  open: SideTab;
  onOpen: (tab: SideTab) => void;
  before?: ReactNode;
  after?: ReactNode;
}) {
  const shown = tabs.find((tab) => tab.id === open);
  if (!shown) return null;
  return (
    <div className="run-side panel">
      {before}
      <TabList label={text('run.side.tabs')} size="small" after={after}>
        {tabs.map((tab) => {
          const name = text(`run.side.${tab.id}`);
          return (
            <Tab
              key={tab.id}
              selected={tab === shown}
              aria-label={tab.fullName ?? name}
              data-tip={tab.fullName ?? name}
              onSelect={() => {
                onOpen(tab.id);
              }}
            >
              {tab.mark}
              {tab.icon}
            </Tab>
          );
        })}
      </TabList>
      <div
        role="tabpanel"
        aria-label={text(`run.side.${shown.id}.panel`)}
        className="tab-panel scrolls"
      >
        {shown.content()}
      </div>
    </div>
  );
}

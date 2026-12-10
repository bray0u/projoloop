import type { ReactNode } from 'react';
import { text } from '../../../domain/strings';
import type { InspectorTab, Selection } from '../../app/session-store';
import { laneRows } from '../../timeline/timeline-rows';
import { ButtonGroup } from '../../ui/ButtonGroup';
import { PanelHead, type HeadMenu } from '../../ui/PanelHead';
import { WholeButtons } from '../../ui/Button';
import {
  BindIcon,
  CostIcon,
  DrivenFirstIcon,
  ReactIcon,
  TimelineIcon,
} from '../../ui/icons';
import { RowPanels } from '../../ui/SettingRow';
import { Tab, TabList } from '../../ui/Tabs';
import type { OrderToggle, Parts } from './parts';
import type { Layer } from '../../../domain/project';
import { isDriven, rankOf, RowOrderProvider, type RowOrder } from './row-order';

export function TimelineContent({ children }: { children: ReactNode }) {
  return <WholeButtons>{children}</WholeButtons>;
}

function Legend() {
  return (
    <p className="inspector-legend">
      <span>
        <ReactIcon />
        {text('inspector.legend.react')}
      </span>
      <span>
        <BindIcon />
        {text('inspector.legend.bind')}
      </span>
      <span>
        <TimelineIcon />
        {text('inspector.legend.timeline')}
      </span>
    </p>
  );
}

export function Section({
  children,
  legend = true,
}: {
  children: ReactNode;
  legend?: boolean;
}) {
  return (
    <section>
      <RowPanels>{children}</RowPanels>
      {legend && <Legend />}
    </section>
  );
}

export interface TabSpec {
  id: InspectorTab;
  icon: ReactNode;
  title?: string | undefined;
  set?: boolean;
  content: () => ReactNode;
}

const ROWS_TABS: ReadonlySet<InspectorTab> = new Set([
  'layer',
  'source',
  'effect',
  'mask',
]);

function rowOrder(parts: Parts, holder: Pick<Layer, 'reactions'>): RowOrder {
  return {
    on: parts.order.on,
    rank: (facts) =>
      rankOf(facts, isDriven(parts.project, parts.scene, holder, facts)),
  };
}

function OrderSwitch({ order }: { order: OrderToggle }) {
  return (
    <ButtonGroup
      className="order-switch"
      label={text('inspector.order')}
      items={[
        {
          label: text('inspector.order.driven'),
          icon: <DrivenFirstIcon />,
          pressed: order.on,
          onRun: order.toggle,
        },
      ]}
    />
  );
}

export function Tabbed({
  holder,
  title,
  menu,
  tabs,
  parts,
}: {
  holder: Pick<Layer, 'reactions'>;
  title: string;
  menu?: HeadMenu | undefined;
  tabs: readonly TabSpec[];
  parts: Parts;
}) {
  const [first] = tabs;
  const shown = tabs.find((tab) => tab.id === parts.tabs.open) ?? first;
  if (!shown) return null;
  return (
    <>
      <PanelHead title={title} menu={menu} />
      <TabList
        label={text('inspector.tabs')}
        size="small"
        after={ROWS_TABS.has(shown.id) && <OrderSwitch order={parts.order} />}
      >
        {tabs.map((tab) => (
          <Tab
            key={tab.id}
            selected={tab === shown}
            className={tab.set ? 'tab-set' : undefined}
            data-tip={tab.title}
            onSelect={() => {
              parts.tabs.set(tab.id);
            }}
          >
            {tab.icon}
            <span>{text(`inspector.tab.${tab.id}`)}</span>
          </Tab>
        ))}
      </TabList>
      <div
        role="tabpanel"
        aria-label={text(`inspector.tab.${shown.id}`)}
        className="tab-panel scrolls"
      >
        <RowOrderProvider value={rowOrder(parts, holder)}>
          {shown.content()}
        </RowOrderProvider>
      </div>
    </>
  );
}

export function timelineTab(parts: Parts, part: Selection): TabSpec[] {
  const { timeline } = parts;
  if (!timeline) return [];
  const lit = laneRows(parts.scene, part).length > 0;
  return [
    {
      id: 'timeline',
      icon: <TimelineIcon />,
      title: lit ? text('inspector.tab.timeline.lit') : undefined,
      set: lit,
      content: () => <TimelineContent>{timeline()}</TimelineContent>,
    },
  ];
}

export function costTab(parts: Parts, selected: string): TabSpec[] {
  const { cost } = parts;
  return cost
    ? [{ id: 'cost', icon: <CostIcon />, content: () => cost(selected) }]
    : [];
}

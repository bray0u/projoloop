import { useId } from 'react';
import { useStore } from 'zustand';
import {
  setAuto,
  type AutoSetting,
  setAutoIncluded,
  setAutoKind,
} from '../../domain/preset-edits';
import {
  AUTO_COUNT_RANGE,
  AUTO_KINDS,
  AUTO_ORDERS,
  AUTO_SURFACES,
  AUTO_UNITS,
  type AutoKind,
  type AutoSetup,
} from '../../domain/show';
import { text } from '../../domain/strings';
import { Button } from '../ui/Button';
import { ButtonGroup } from '../ui/ButtonGroup';
import { ChoiceButtons } from '../ui/ChoiceButtons';
import { LoopIcon, SlidersIcon } from '../ui/icons';
import { RegionHeading } from '../ui/RegionHeading';
import { CheckField, SelectField } from '../ui/SelectField';
import { NumberRow } from '../ui/SettingRow';
import { autoCandidates, autoItems, autoLeft, type AutoState } from './auto';
import type { Moment } from '../../domain/launch';
import type { Project } from '../../domain/project';
import { useBindAction } from './BindControls';
import type { ShowServices } from './services';
import { useBeatNow } from './use-beat-now';
import { Hint } from '../ui/Hint';

const AUTO = { kind: 'auto' } as const;

const KIND_ITEM = {
  scenes: 'scene',
  presets: 'preset',
  arrangements: 'arrangement',
} as const;

function hasAny(project: Project, kind: AutoKind): boolean {
  const list = {
    scenes: project.scenes,
    presets: project.showPresets,
    arrangements: project.arrangements,
  }[kind];
  return list.length > 0;
}

const kindName = (kind: AutoKind) => text(`auto.kinds.${kind}`);

function kindsList(kinds: readonly AutoKind[]): string {
  const names = kinds.map((kind, at) => {
    const name = text(`auto.does.${kind}`);
    return at === 0 ? name : name.toLowerCase();
  });
  return new Intl.ListFormat('en', { type: 'conjunction' }).format(names);
}

function padNote(
  setup: AutoSetup,
  auto: Pick<AutoState, 'next' | 'nextPicks' | 'playing'>,
  left: number | undefined,
): string {
  if (auto.playing) return text('auto.playing', { name: auto.playing.name });
  const next = auto.next;
  const unit = (count: number) =>
    text(`auto.unit.${setup.unit}${count === 1 ? '.one' : ''}`, {
      count: String(count),
    });
  if (next !== undefined && left !== undefined) {
    return text(auto.nextPicks ? 'auto.next.each' : 'auto.next', {
      name: next.name,
      left: unit(Math.max(1, Math.ceil(left))),
    });
  }
  return text(`auto.does.${setup.order}`, {
    kinds: kindsList(setup.kinds),
    every: unit(setup.count),
  });
}

export function AutoSetupPanel({ services }: { services: ShowServices }) {
  const { store, run } = services;
  const project = useStore(store, (state) => state.project);
  const editing = useStore(run, (state) => state.editing === 'enabled');
  const why = useId();
  const setup = project.auto;
  const have = AUTO_KINDS.filter((kind) => hasAny(project, kind));
  const set = <Key extends AutoSetting>(key: Key, value: AutoSetup[Key]) =>
    store.commit(setAuto(key, value));
  const left = new Set(setup.leftOut);
  const candidates = autoCandidates(project);
  return (
    <div className="auto-setup" role="group" aria-label={text('auto.setup')}>
      {!editing && <Hint id={why}>{text('auto.locked')}</Hint>}
      <fieldset disabled={!editing}>
        {have.length > 1 && (
          <div
            className="auto-includes"
            role="group"
            aria-label={text('auto.kinds')}
          >
            <span>{text('auto.kinds')}</span>
            <div className="auto-includes-list">
              {have.map((kind) => (
                <CheckField
                  key={kind}
                  label={kindName(kind)}
                  checked={setup.kinds.includes(kind)}
                  disabled={
                    !editing ||
                    (setup.kinds.length === 1 && setup.kinds.includes(kind))
                  }
                  onChange={(on) => {
                    store.commit(setAutoKind(kind, on));
                  }}
                />
              ))}
            </div>
          </div>
        )}
        <ChoiceButtons
          label={text('auto.order')}
          value={setup.order}
          choices={AUTO_ORDERS}
          name={(choice) => text(`auto.order.${choice}`)}
          unavailableBecause={editing ? undefined : why}
          onChange={(choice) => set('order', choice)}
        />
        {project.projectionArrangement.mappingSurfaces.length > 1 && (
          <ChoiceButtons
            label={text('auto.surfaces')}
            value={setup.surfaces}
            choices={AUTO_SURFACES}
            name={(choice) => text(`auto.surfaces.${choice}`)}
            unavailableBecause={editing ? undefined : why}
            onChange={(choice) => set('surfaces', choice)}
          />
        )}
        <SelectField
          label={text('auto.every')}
          value={setup.unit}
          choices={AUTO_UNITS}
          name={(choice) => text(`auto.every.${choice}`)}
          onChange={(choice) => set('unit', choice)}
        />
        <NumberRow
          label={text('auto.count')}
          unit={text(`auto.every.${setup.unit}.unit`)}
          value={setup.count}
          range={AUTO_COUNT_RANGE}
          whole
          onCommit={(count) => set('count', count)}
        />
        <div
          className="auto-includes"
          role="group"
          aria-label={text('auto.includes')}
        >
          <span>{text('auto.includes')}</span>
          <div className="auto-includes-list">
            {setup.kinds.map((kind) => (
              <div key={kind} className="auto-includes-kind">
                {setup.kinds.length > 1 && (
                  <RegionHeading level={4}>{kindName(kind)}</RegionHeading>
                )}
                {candidates
                  .filter((item) => item.kind === KIND_ITEM[kind])
                  .map((item) => (
                    <CheckField
                      key={item.id}
                      label={item.name}
                      checked={!left.has(item.id)}
                      disabled={!editing}
                      onChange={(on) => {
                        store.commit(setAutoIncluded(item.id, on));
                      }}
                    />
                  ))}
              </div>
            ))}
          </div>
        </div>
      </fieldset>
    </div>
  );
}

export function autoNote(
  project: Project,
  auto: AutoState,
  at: Moment,
): string {
  const left = auto.on
    ? autoLeft(project.auto, project.launchTiming, auto.start, at)
    : undefined;
  return padNote(project.auto, auto, left);
}

function padWords(
  project: Project,
  auto: AutoState,
  usable: boolean,
  beat: number,
): { tip: string; note: string } {
  const tip = text(auto.on ? 'auto.off' : 'auto.on');
  return {
    tip: usable ? tip : text('auto.unusable'),
    note: autoNote(project, auto, { beat, timeMs: performance.now() }),
  };
}

function AutoButton({ services }: { services: ShowServices }) {
  const { store, run } = services;
  const project = useStore(store, (state) => state.project);
  const auto = useStore(run.auto.state);
  const beat = useBeatNow(services, auto.on);
  const usable = autoItems(project).length >= 2;
  const { tip, note } = padWords(project, auto, usable, beat);
  return (
    <Button
      recess="none"
      className="preset-pad auto-pad slab-part"
      aria-pressed={auto.on}
      aria-disabled={!usable && !auto.on}
      aria-label={text('run.auto')}
      data-tip={tip}
      onClick={() => {
        if (usable || auto.on) run.auto.toggle();
      }}
    >
      <span className="pad-name">
        <LoopIcon />
        {text('run.auto')}
      </span>
      <span className="tile-note">{note}</span>
    </Button>
  );
}

export function AutoCell({
  services,
  edges,
  open,
  onOpen,
}: {
  services: ShowServices;
  edges: string;
  open: boolean;
  onOpen: (open: boolean) => void;
}) {
  const bind = useBindAction(services, AUTO, text('run.auto'));
  return (
    <li className={`preset-pad-cell ${edges}`}>
      <AutoButton services={services} />
      <ButtonGroup
        label={text('auto.actions')}
        items={[
          bind,
          {
            label: text('auto.setup'),
            icon: <SlidersIcon />,
            pressed: open,
            onRun: () => {
              onOpen(!open);
            },
          },
        ]}
      />
    </li>
  );
}

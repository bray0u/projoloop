import { writeFileSync } from 'node:fs';
import process from 'node:process';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { expect, it } from 'vitest';
import type { Control } from '../../src/domain/definitions/controls';
import {
  ControlGlyph,
  GlyphDefs,
} from '../../src/renderer/controllers/ControlGlyph';
import { AddButton } from '../../src/renderer/ui/AddButton';
import { Action, Button, RowButtons } from '../../src/renderer/ui/Button';
import { ButtonGroup } from '../../src/renderer/ui/ButtonGroup';
import type { Preset } from '../../src/domain/presets';
import { PresetSlabs } from '../../src/renderer/presets/PresetSlabs';
import type { PickerCard } from '../../src/renderer/ui/card-search';
import { CardPicker, type BelowRoom } from '../../src/renderer/ui/CardPicker';
import { CodeBox } from '../../src/renderer/ui/CodeBox';
import { ChoiceButtons } from '../../src/renderer/ui/ChoiceButtons';
import { LockSwitch } from '../../src/renderer/ui/LockSwitch';
import { Collapsible } from '../../src/renderer/ui/Collapsible';
import { Dialog, Section } from '../../src/renderer/ui/Dialog';
import { Grip } from '../../src/renderer/ui/Grip';
import { Hint } from '../../src/renderer/ui/Hint';
import { PanelHead } from '../../src/renderer/ui/PanelHead';
import { RegionHeading } from '../../src/renderer/ui/RegionHeading';
import * as icons from '../../src/renderer/ui/icons';
import { Select } from '../../src/renderer/ui/Select';
import {
  CheckField,
  Field,
  SelectField,
} from '../../src/renderer/ui/SelectField';
import { NumberRow, SwitchRow } from '../../src/renderer/ui/SettingRow';
import { Slider } from '../../src/renderer/ui/Slider';
import { ShareBar } from '../../src/renderer/cost/CostCharts';
import { AddTab, Tab, TabList } from '../../src/renderer/ui/Tabs';
import { NumberField } from '../../src/renderer/ui/ValueField';

const out = process.env.KIT_BOARDS_OUT;
const samples: Record<string, string> = {};
const noop = () => undefined;
const ok = { ok: true } as const;

function sample(name: string, element: ReactElement, then?: () => void) {
  const { container } = render(element);
  then?.();
  const modal = document.querySelector('.modal-backdrop');
  samples[name] = modal ? modal.outerHTML : container.innerHTML;
  cleanup();
}

const {
  BindIcon,
  DeleteIcon,
  DuplicateIcon,
  EffectIcon,
  LayerIcon,
  MaskIcon,
  MineIcon,
  NextIcon,
  PauseIcon,
  PresetsIcon,
  PreviousIcon,
  ReactIcon,
  RenameIcon,
  SettingsIcon,
} = icons;

function controls() {
  sample('btn-normal', <Button>Open…</Button>);
  sample('btn-primary', <Button tone="primary">Open…</Button>);
  sample('btn-danger', <Button tone="danger">Open…</Button>);
  sample('btn-quiet', <Button tone="quiet">Open…</Button>);
  sample('btn-link', <Button tone="link">Open…</Button>);
  sample(
    'btn-icon',
    <Button aria-label="Settings" title="Settings">
      <SettingsIcon />
    </Button>,
  );
  sample('btn-on', <Button aria-pressed={true}>Editing</Button>);
  sample('btn-disabled', <Button disabled>Open…</Button>);
  sample(
    'btn-primary-disabled',
    <Button tone="primary" disabled>
      Show
    </Button>,
  );
  sample(
    'btn-row',
    <RowButtons>
      <Button>Add files…</Button>
    </RowButtons>,
  );
  sample('btn-large', <Button size="large">New project</Button>);
  sample(
    'add-row',
    <RowButtons>
      <AddButton>+ Layer</AddButton>
    </RowButtons>,
  );
  sample('add-under', <AddButton under>+ Effect</AddButton>);
  sample('grip', <Grip />);
  sample('grip-button', <Grip label="Move Layer 1" tip="Alt+↑ / Alt+↓" />);
  const twoClick = (
    <Action
      label="Remove controller"
      unavailableBecause={undefined}
      onRun={noop}
      twoClick
    />
  );
  sample('two-click', twoClick);
  sample('two-click-armed', twoClick, () => {
    fireEvent.click(screen.getByRole('button'));
  });

  const sceneActions = [
    { label: 'Rename', icon: <RenameIcon />, onRun: noop },
    { label: 'Duplicate', icon: <DuplicateIcon />, onRun: noop },
    { label: 'Delete', icon: <DeleteIcon />, danger: true, onRun: noop },
  ];
  const group = (
    <ButtonGroup label="Actions for Scene 1" items={sceneActions} />
  );
  sample('group-icons', group);
  sample('group-armed', group, () => {
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
  });
  sample(
    'group-states',
    <ButtonGroup
      label="Playback"
      items={[
        { label: 'Previous', icon: <PreviousIcon />, onRun: noop },
        { label: 'Pause', icon: <PauseIcon />, lit: true, onRun: noop },
        {
          label: 'Next',
          icon: <NextIcon />,
          unavailable: 'Nothing is next.',
          onRun: noop,
        },
        { label: 'Follow', pressed: true, onRun: noop },
      ]}
    />,
  );
  sample(
    'group-words',
    <ButtonGroup
      label="Entry"
      items={[
        { label: 'Add next', onRun: noop },
        { label: 'Remove', onRun: noop },
      ]}
    />,
  );
  sample(
    'group-wraps',
    <div style={{ width: 230 }}>
      <ButtonGroup
        label="Presets of Particles"
        wraps
        items={[
          'Fireworks',
          'Flock',
          'Starfield',
          'Embers',
          'Snow',
          'Edge Sparks',
          'Vortex',
          'Fountain',
          'Beat Burst',
        ].map((label) => ({ label, onRun: noop }))}
      />
    </div>,
  );

  sample(
    'choice-label',
    <ChoiceButtons
      label="Snap"
      value="1/4"
      choices={['Bar', 'Beat', '1/2', '1/4', '1/8']}
      name={(choice) => choice}
      onChange={noop}
    />,
  );
  sample(
    'choice-bare',
    <ChoiceButtons
      bare
      label="View"
      value="Layers"
      choices={['Layers', 'Timeline']}
      name={(choice) => choice}
      onChange={noop}
    />,
  );

  const lockSwitch = (locked: boolean) => (
    <LockSwitch
      label="View"
      locked={locked}
      lockName={locked ? 'Editing: Locked' : 'Editing: Enabled'}
      ask="Unlock?"
      value="Arrangement"
      choices={['Arrangement', 'Preset']}
      name={(choice) => choice}
      onLock={noop}
      onUnlock={noop}
      onChange={noop}
    />
  );
  sample('choice-lock-open', lockSwitch(false));
  sample('choice-lock-locked', lockSwitch(true));

  sample(
    'tray',
    <nav className="tray" aria-label="Workspaces">
      <Button tone="quiet" aria-pressed={true}>
        Prepare
      </Button>
      <Button tone="quiet" aria-pressed={false}>
        Map
      </Button>
      <Button tone="quiet" aria-pressed={false}>
        Run
      </Button>
    </nav>,
  );
  sample(
    'tray-joined',
    <div className="tray joined" role="group" aria-label="Beat">
      <Button>120 BPM</Button>
      <Button>Tap</Button>
      <Button>Start</Button>
    </div>,
  );
  sample('well', <span className="well">120 BPM</span>);
  sample('keycap', <span className="keycap">T</span>);

  sample(
    'field-text',
    <Field label="Name">
      <input type="text" defaultValue="Kick Bloom" />
    </Field>,
  );
  sample(
    'field-disabled',
    <Field label="Name">
      <input type="text" defaultValue="Kick Bloom" disabled />
    </Field>,
  );
  sample(
    'field-list',
    <SelectField
      label="Blend"
      value="normal"
      choices={['normal', 'add', 'multiply']}
      name={(choice) => choice.charAt(0).toUpperCase() + choice.slice(1)}
      onChange={noop}
    />,
  );
  sample(
    'field-refused',
    <NumberField
      label="Loop"
      value={4}
      range={{ min: 1, max: 64 }}
      onCommit={() => ({ ok: false }) as never}
    />,
    () => {
      const box = screen.getByRole('textbox');
      fireEvent.change(box, { target: { value: '0' } });
      fireEvent.keyDown(box, { key: 'Enter' });
      box.setAttribute('value', '0');
    },
  );
  sample('hint', <Hint>Double-click a lane to add a point.</Hint>);
  sample(
    'code-box',
    <CodeBox
      label="Code"
      value={[
        'void mainImage(out vec4 c, in vec2 p) {',
        '  vec2 uv = p / iResolution.xy',
        '  c = vec4(uv, 0.5, 1.0);',
        '}',
      ].join('\n')}
      bad={new Set([2])}
      maxLength={100000}
      onChange={noop}
    />,
  );

  sample('check-on', <CheckField label="Invert" checked onChange={noop} />);
  sample(
    'check-off',
    <CheckField label="Invert" checked={false} onChange={noop} />,
  );
  sample(
    'check-disabled',
    <CheckField label="Invert" checked disabled onChange={noop} />,
  );

  sample('slider', <Slider value={40} min={0} max={100} onChange={noop} />);
  sample(
    'slider-disabled',
    <Slider value={40} min={0} max={100} disabled onChange={noop} />,
  );

  sample(
    'meter',
    <span className="meter-groove" style={{ display: 'block', width: 120 }}>
      <b style={{ width: '40%' }} />
    </span>,
  );
  sample(
    'meter-part',
    <ShareBar part="effects" ms={1.5} budget={16.7} scale={10} />,
  );

  const rowIcons = (
    <>
      <Button tone="quiet" className="row-icon on" aria-label="React to audio">
        <ReactIcon />
      </Button>
      <Button tone="quiet" className="row-icon" aria-label="Bind a control">
        <BindIcon />
      </Button>
    </>
  );
  sample(
    'row-icons',
    <NumberRow
      label="Opacity (%)"
      value={0.6}
      range={{ min: 0, max: 1 }}
      scale={100}
      onCommit={() => ok}
      actions={rowIcons}
    />,
  );
  sample(
    'row-number',
    <NumberRow
      label="Feather (px)"
      value={12}
      range={{ min: 0, max: 100 }}
      onCommit={() => ok}
    />,
  );
  sample(
    'row-switch',
    <SwitchRow label="Loop" checked onChange={noop} actions={rowIcons} />,
  );

  sample(
    'tabs-small',
    <>
      <TabList label="Inspector" size="small">
        <Tab selected onSelect={noop}>
          <LayerIcon />
          <span>Layer</span>
        </Tab>
        <Tab selected={false} onSelect={noop}>
          <EffectIcon />
          <span>Source</span>
        </Tab>
        <Tab selected={false} onSelect={noop} className="tab-set">
          <MaskIcon />
          <span>Mask</span>
        </Tab>
      </TabList>
      <div role="tabpanel" aria-label="Layer" className="tab-panel">
        <p className="note">The content of the selected tab.</p>
      </div>
    </>,
  );
  sample(
    'tabs-large',
    <TabList
      label="Scenes"
      size="large"
      after={<AddTab label="Add a scene" onClick={noop} />}
    >
      <Tab selected onSelect={noop}>
        <span>Scene 1</span>
      </Tab>
      <Tab selected={false} onSelect={noop}>
        <span>Scene 2</span>
      </Tab>
    </TabList>,
  );

  const thumb = (name: string) => (
    <span className={`scene-thumb ${name}`} aria-hidden="true" />
  );
  const starts = (
    <div className="field-line">
      <span>Starts with</span>
      <Select
        label="Starts with"
        value="a"
        choices={[
          { value: 'a', name: 'Scene 1', picture: thumb('k-t1') },
          { value: 'b', name: 'Scene 2', picture: thumb('k-t2') },
          { value: 'none', name: 'None', picture: thumb('') },
        ]}
        onChange={noop}
      />
    </div>
  );
  sample('picture-closed', starts);
  sample('picture-open', starts, () => {
    fireEvent.click(screen.getByRole('combobox', { name: 'Starts with' }));
  });
  const display = (off: boolean) => (
    <div className="field">
      <label htmlFor="k-display">Display</label>
      <Select
        id="k-display"
        value=""
        disabled={off}
        first={{ name: 'None' }}
        choices={[
          { value: '1', name: 'Display 1 (1920 × 1080)' },
          { value: '2', name: 'Display 2 · used by Output 1', disabled: true },
          { value: '3', name: 'Display 3 (3840 × 2160)' },
        ]}
        onChange={noop}
      />
    </div>
  );
  sample('list-off', display(true));
  sample('list-open', display(false), () => {
    fireEvent.click(screen.getByRole('combobox', { name: 'Display' }));
  });
  sample(
    'list-apart',
    <div className="field">
      <label htmlFor="k-preset">Preset</label>
      <Select
        id="k-preset"
        value=""
        first={{ name: 'Choose a look', disabled: true }}
        choices={[
          { value: 'crisp', name: 'Crisp Detail' },
          { value: 'soft', name: 'Soft Edge' },
          {
            value: 'night',
            name: 'Night',
            picture: <MineIcon />,
            apart: true,
          },
          { value: 'stage', name: 'Stage', picture: <MineIcon /> },
        ]}
        onChange={noop}
      />
    </div>,
    () => {
      fireEvent.click(screen.getByRole('combobox', { name: 'Preset' }));
    },
  );
}

const pickerCards = [
  {
    id: 'transform',
    name: 'Transform',
    group: 'transform',
    about: 'Move, scale, rotate',
  },
  {
    id: 'adjust',
    name: 'Color adjustment',
    group: 'color',
    about: 'Brightness, contrast, saturation, gamma',
  },
  {
    id: 'wave',
    name: 'Wave',
    group: 'distort',
    about: 'Bends the picture along a wave',
  },
  {
    id: 'trails',
    name: 'Trails',
    group: 'time',
    about: 'Moving things leave a fading tail',
    badge: 'Keeps frames',
  },
  {
    id: 'echo',
    name: 'Echo',
    group: 'time',
    about: 'Repeats the picture a few frames late',
  },
];

const pickerGroups = [
  { id: 'transform', name: 'Transform' },
  { id: 'color', name: 'Color' },
  { id: 'distort', name: 'Distort' },
  { id: 'time', name: 'Time' },
];

const pickerText = {
  search: 'Search effects',
  placeholder: 'Search…',
  groups: 'Effect families',
  all: 'All',
  none: (query: string) => `No effect matches “${query}”.`,
  clear: 'Clear search',
  foot: 'Effects run in order.',
  enter: 'adds the first effect',
  escape: 'closes',
};

const slabPresets: Preset[] = [
  { effect: 'adjust', name: 'Warm', values: {}, mine: false },
  { effect: 'adjust', name: 'Faded', values: {}, mine: false },
  { effect: 'adjust', name: 'Night', values: {}, mine: true },
];

function presetSlabs(card: PickerCard, room: BelowRoom) {
  return (
    <PresetSlabs
      card={card}
      presets={slabPresets}
      shown
      room={room}
      onChoose={noop}
    />
  );
}

function trialPane(card: { name: string; about?: string } | undefined) {
  return (
    <section className="trial-pane" aria-label="Preview">
      <div className="trial-words">
        <div>
          <p className="trial-name">{card?.name}</p>
          <p className="trial-about">{card?.about}</p>
        </div>
      </div>
      <div className="trial-well" />
    </section>
  );
}

function containers() {
  sample('heading', <RegionHeading level={2}>Region heading</RegionHeading>);
  sample(
    'panel-head',
    <PanelHead title="Layers">
      <AddButton>+ Layer</AddButton>
    </PanelHead>,
  );
  sample(
    'section',
    <Section title="Outputs" action={<Button>Add output</Button>}>
      <p className="note">A module: raised from the ground.</p>
    </Section>,
  );
  sample(
    'fold-open',
    <Collapsible title="Playlist" open onToggle={noop}>
      <p className="note">Its content shows under the line.</p>
    </Collapsible>,
  );
  sample(
    'fold-closed',
    <Collapsible title="Entries" open={false} onToggle={noop}>
      <p />
    </Collapsible>,
  );
  sample(
    'fold-aside',
    <Collapsible
      title="Entries"
      open={false}
      onToggle={noop}
      aside={<span className="entry-count">12</span>}
    >
      <p />
    </Collapsible>,
  );
  sample(
    'modal',
    <Dialog title="Delete Layer 2?" className="delete-dialog" onClose={noop}>
      <div className="modal-body delete-body">
        <p>2 bindings go with it.</p>
        <p className="hint">Undo brings them back.</p>
        <div className="dialog-actions">
          <Button>Cancel</Button>
          <Button tone="danger">Delete</Button>
        </div>
      </div>
    </Dialog>,
  );
  sample(
    'modal-small',
    <Dialog title="Rename the scene" className="x" small onClose={noop}>
      <Field label="Name">
        <input type="text" defaultValue="Kick Bloom" />
      </Field>
      <div className="dialog-actions">
        <Button>Cancel</Button>
        <Button tone="primary">Rename</Button>
      </div>
    </Dialog>,
  );
  sample(
    'card-picker',
    <Dialog
      title="Add effect"
      subtitle="to Layer 1"
      className="effect-picker"
      onClose={noop}
    >
      <CardPicker
        cards={pickerCards}
        groups={pickerGroups}
        text={pickerText}
        onChoose={noop}
      />
    </Dialog>,
  );
  sample(
    'card-picker-presets',
    <Dialog
      title="Add effect"
      subtitle="to Layer 1"
      className="effect-picker"
      onClose={noop}
    >
      <CardPicker
        cards={pickerCards}
        groups={pickerGroups}
        text={pickerText}
        preview={{ onShow: noop, side: trialPane }}
        tools={
          <ButtonGroup
            label="Show presets"
            items={[
              {
                label: 'Show presets',
                icon: <PresetsIcon />,
                pressed: true,
                onRun: noop,
              },
            ]}
          />
        }
        below={presetSlabs}
        onChoose={noop}
      />
    </Dialog>,
  );
}

function pictures() {
  const names = Object.keys(icons).filter((name) => name.endsWith('Icon'));
  for (const name of names) {
    const Icon = (icons as Record<string, unknown>)[name] as () => ReactElement;
    sample('icon-' + name.replace(/Icon$/, ''), <Icon />);
  }
  samples['icon-names'] = JSON.stringify(
    names.map((name) => name.replace(/Icon$/, '')),
  );
  sample('glyph-defs', <GlyphDefs />);
  const glyph = (
    name: string,
    control: Control,
    props: Partial<Parameters<typeof ControlGlyph>[0]> = {},
  ) => {
    sample('glyph-' + name, <ControlGlyph control={control} {...props} />);
  };
  for (let index = 0; index <= 16; index += 1)
    glyph('button-' + String(index), { type: 'button', index });
  for (let index = 0; index <= 3; index += 1)
    glyph('axis-' + String(index), { type: 'axis', index });
  glyph('key-Q', { type: 'key', code: 'KeyQ' });
  glyph('key-Space', { type: 'key', code: 'Space' });
  glyph('key-Up', { type: 'key', code: 'ArrowUp' });
  glyph('note', { type: 'note', channel: 1, number: 36 });
  glyph('cc', { type: 'cc', channel: 1, number: 7 });
  glyph('pitch', { type: 'pitch', channel: 1 });
  glyph('numbered-button', { type: 'button', index: 3 }, { standard: false });
  glyph('numbered-axis', { type: 'axis', index: 1 }, { standard: false });
  const a: Control = { type: 'button', index: 0 };
  glyph('size-row', a, { size: 'row' });
  glyph('size-tile', a, { size: 'tile' });
  glyph('size-bind', a, { size: 'bind' });
  glyph('off', a, { connected: false });
  glyph('off-stick', { type: 'axis', index: 0 }, { connected: false });
  glyph('off-key', { type: 'key', code: 'KeyQ' }, { connected: false });
}

it('draws the kit parts', () => {
  controls();
  containers();
  pictures();
  expect(Object.keys(samples).length).toBeGreaterThan(100);
  if (out) writeFileSync(out, JSON.stringify(samples, null, 1));
});

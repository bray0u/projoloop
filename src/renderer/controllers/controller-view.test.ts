import { describe, expect, it } from 'vitest';
import { addController } from '../../domain/binding-edits';
import { allTargets, newBinding } from '../../domain/bindings';
import type {
  BindingId,
  Control,
  ControllerId,
} from '../../domain/definitions/controls';
import { createNewProject } from '../../domain/new-project';
import type { Project } from '../../domain/project';
import { createProjectStore } from '../../domain/project-store';
import { sequentialIds } from '../../domain/test-ids';
import type { ControlsState } from '../controls/controls-runtime';
import {
  entries,
  midiGroups,
  STANDARD_PAD,
  viewControls,
} from './controller-view';

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const MIDI = id(60) as ControllerId;
const note = (number: number): Control => ({
  type: 'note',
  channel: 1,
  number,
});
const cc = (number: number): Control => ({ type: 'cc', channel: 1, number });

function project(): Project {
  const store = createProjectStore(createNewProject(sequentialIds()));
  store.commit(addController(MIDI, 'midi', 'Launchpad'));
  return store.getState().project;
}

function withBinding(base: Project, control: Control): Project {
  const spec = allTargets(base)[0]!;
  const binding = newBinding({
    id: id(80) as BindingId,
    controller: MIDI,
    control,
    spec,
  });
  return { ...base, bindings: [binding] };
}

const state = (change: Partial<ControlsState> = {}): ControlsState => ({
  midi: { permission: 'granted', inputs: [], outputs: [] },
  osc: 'off',
  gamepadAccess: true,
  pads: [],
  pairings: {},
  slots: {},
  learn: undefined,
  test: undefined,
  listenOnly: false,
  lastInputAt: {},
  liveVersion: 0,
  ...change,
});

describe('entries', () => {
  it('lists project controllers with their device, then new devices', () => {
    const listed = entries(
      state({
        midi: {
          permission: 'granted',
          inputs: [
            { id: 'in-1', name: 'Launchpad', connected: true },
            { id: 'in-2', name: 'Faders', connected: true },
          ],
          outputs: [],
        },
        pairings: {
          [MIDI]: {
            kind: 'midi',
            input: { id: 'in-1', name: 'Launchpad' },
            output: null,
          },
        },
        pads: [{ slot: 0, model: 'Pad', standard: false }],
      }),
      project(),
    );
    expect(
      listed.map((entry) => [entry.key, entry.controller?.name, entry.device]),
    ).toEqual([
      [MIDI, 'Launchpad', { kind: 'midi', port: 'in-1', name: 'Launchpad' }],
      ['midi:in-2', undefined, { kind: 'midi', port: 'in-2', name: 'Faders' }],
      [
        'gamepad:0',
        undefined,
        { kind: 'gamepad', slot: 0, model: 'Pad', standard: false },
      ],
    ]);
  });

  it('keeps a controller whose device is away, without a device', () => {
    expect(entries(state(), project())).toEqual([
      { key: MIDI, controller: project().controllers[0], device: undefined },
    ]);
  });
});

describe('viewControls', () => {
  it('shows every control of a standard game controller', () => {
    const shown = viewControls(project(), undefined, [], true);
    expect(shown.map((entry) => entry.control)).toEqual(STANDARD_PAD);
    expect(STANDARD_PAD).toHaveLength(21);
  });

  it('shows bound and touched MIDI controls once each, with readings', () => {
    const bound = withBinding(project(), note(36));
    const shown = viewControls(
      bound,
      MIDI,
      [
        { control: note(36), raw: 100, pressed: true },
        { control: cc(7), raw: 64, pressed: true },
      ],
      false,
    );
    expect(
      shown.map((entry) => [
        entry.control,
        entry.raw,
        entry.pressed,
        entry.bindings.map((binding) => binding.id),
      ]),
    ).toEqual([
      [note(36), 100, true, [id(80)]],
      [cc(7), 64, true, []],
    ]);
  });

  it('shows only touched controls for a device new to the project', () => {
    const shown = viewControls(
      project(),
      undefined,
      [{ control: cc(1), raw: 0, pressed: false }],
      false,
    );
    expect(shown.map((entry) => entry.control)).toEqual([cc(1)]);
  });
});

describe('midiGroups', () => {
  it('groups pads, knobs and faders, and pitch bend, in number order', () => {
    const shown = viewControls(
      project(),
      undefined,
      [
        note(40),
        cc(9),
        note(36),
        { type: 'pitch', channel: 1 } as Control,
        cc(2),
      ].map((control) => ({ control, raw: 0, pressed: false })),
      false,
    );
    const groups = midiGroups(shown);
    expect(groups.pads.map((entry) => entry.control)).toEqual([
      note(36),
      note(40),
    ]);
    expect(groups.dials.map((entry) => entry.control)).toEqual([cc(2), cc(9)]);
    expect(groups.bends).toHaveLength(1);
  });

  it('puts pitch bends in channel order', () => {
    const bend = (channel: number) => ({ type: 'pitch', channel }) as Control;
    const shown = viewControls(
      project(),
      undefined,
      [bend(3), bend(1), bend(2)].map((control) => ({
        control,
        raw: 0,
        pressed: false,
      })),
      false,
    );
    expect(midiGroups(shown).bends.map((entry) => entry.control)).toEqual([
      bend(1),
      bend(2),
      bend(3),
    ]);
  });
});

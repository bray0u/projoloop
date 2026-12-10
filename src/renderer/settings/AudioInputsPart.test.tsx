import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  addAudioInput,
  addReaction,
  newReaction,
  setBeatSource,
} from '../../domain/audio-edits';
import type { AudioPairing } from '../../domain/bridge';
import type { AudioInputId, ReactionId } from '../../domain/definitions/audio';
import { createNewProject } from '../../domain/new-project';
import { onAirGuard } from '../../domain/on-air';
import { createProjectStore } from '../../domain/project-store';
import { sequentialIds } from '../../domain/test-ids';
import { createAudioRuntime } from '../audio/audio-runtime';
import { meterReading, stateText } from '../audio/readings';
import {
  fakeCapturer,
  groupAction,
  pressGroupAction,
  quietPairingApi,
  lineNames,
  chooseIn,
} from '../test-kit';
import {
  AudioInputsPart,
  defaultSource,
  stateLook,
  startRefusal,
  systemAudioAvailable,
  usesText,
} from './AudioInputsPart';

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

function stubDevices(devices: { deviceId: string; label: string }[]) {
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      enumerateDevices: () =>
        Promise.resolve(
          devices.map((device) => ({ ...device, kind: 'audioinput' })),
        ),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    },
  });
}

afterEach(() => {
  Reflect.deleteProperty(navigator, 'mediaDevices');
});

async function setup(
  options: {
    paired?: AudioPairing;
    onAir?: boolean;
    second?: boolean;
    pairedSecond?: AudioPairing;
  } = {},
) {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const main = store.getState().project.audioInputs[0]!.id;
  const second = sequentialIds(50)() as AudioInputId;
  if (options.second) store.commit(addAudioInput(second));
  const api = quietPairingApi();
  if (options.paired) await api.pairAudio(main, options.paired);
  if (options.pairedSecond) await api.pairAudio(second, options.pairedSecond);
  const fake = fakeCapturer();
  const audio = createAudioRuntime({ store, api, capture: fake.capture });
  render(
    <AudioInputsPart
      store={store}
      audio={audio}
      onAir={options.onAir ?? false}
      newId={sequentialIds(70)}
    />,
  );
  await settle();
  const card = (name = 'Main audio') => screen.getByRole('region', { name });
  const inputs = () => store.getState().project.audioInputs;
  const menu = (name: string, action: string) => {
    pressGroupAction(card(name), `Actions for ${name}`, action);
  };
  return { store, audio, fake, main, second, card, inputs, menu, api };
}

const system: AudioPairing = { kind: 'system' };

describe('Settings, Audio inputs', () => {
  it('shows one card per input with its state, and captures nothing by opening', async () => {
    stubDevices([]);
    const { card, fake } = await setup({ second: true });
    expect(
      within(card()).getByRole('status', { name: 'State of Main audio' }),
    ).toHaveTextContent('○ Not paired');
    expect(card('Audio 2')).toBeVisible();
    expect(fake.sinks.size).toBe(0);
  });

  it('holds the source of the first setup until Start listening keeps it, starts, and follows the music', async () => {
    stubDevices([{ deviceId: 'd1', label: 'Line in' }]);
    const { card, audio, main, store } = await setup();
    expect(screen.getByText(/keeps it for this computer/)).toBeVisible();
    expect(screen.getByText(/^Choose a source\./)).toBeVisible();
    expect(screen.queryByText(/is chosen for you/)).toBeNull();
    chooseIn(
      within(card()).getByRole('combobox', { name: 'Source' }),
      'device:d1',
    );
    await settle();
    expect(await audio.pairing(main)).toBeUndefined();
    expect(
      screen.getByRole('status', { name: 'State of Main audio' }),
    ).toHaveTextContent('○ Not kept yet');
    const start = screen.getByRole('button', {
      name: 'Start listening to Main audio',
    });
    expect(start).toHaveAttribute('aria-disabled', 'false');
    expect(start).toHaveClass('btn-primary');
    fireEvent.click(start);
    await settle();
    await settle();
    expect(await audio.pairing(main)).toEqual({
      kind: 'device',
      deviceId: 'd1',
      label: 'Line in',
    });
    expect(
      screen.getByRole('status', { name: 'State of Main audio' }),
    ).toHaveTextContent('● Capturing · Line in');
    expect(store.getState().project.beatClock).toMatchObject({
      source: 'audio',
      input: main,
    });
    expect(screen.queryByText(/keeps it for this computer/)).toBeNull();
    expect(
      within(card()).getByRole('combobox', { name: 'Source' }),
    ).toHaveValue('device:d1');
  });

  it('starts the first setup on Windows system audio, elsewhere on nothing', () => {
    expect(defaultSource(true)).toEqual({
      value: 'system',
      pairing: { kind: 'system' },
    });
    expect(defaultSource(false)).toEqual({ value: '', pairing: undefined });
  });

  it('pairs a device at once once the setup is done, then starts and stops listening to that input alone', async () => {
    stubDevices([
      { deviceId: 'd1', label: 'Line in' },
      { deviceId: 'd2', label: '' },
    ]);
    const { card, fake, audio, main } = await setup({
      second: true,
      pairedSecond: system,
    });
    const source = within(card()).getByRole('combobox', { name: 'Source' });
    expect(lineNames(source)).toEqual([
      'Not paired',
      'Line in',
      'Audio input 2',
    ]);
    const start = screen.getByRole('button', {
      name: 'Start listening to Main audio',
    });
    expect(start).toHaveAttribute('aria-disabled', 'true');
    expect(start).toHaveAccessibleDescription('Not paired');
    expect(start).not.toHaveClass('btn-primary');
    fireEvent.click(start);
    await settle();
    expect(fake.sinks.size).toBe(0);
    chooseIn(
      within(card()).getByRole('combobox', { name: 'Source' }),
      'device:d1',
    );
    await settle();
    expect(await audio.pairing(main)).toEqual({
      kind: 'device',
      deviceId: 'd1',
      label: 'Line in',
    });
    const state = () =>
      screen.getByRole('status', { name: 'State of Main audio' });
    expect(state()).toHaveTextContent('○ Stopped');
    expect(start).toHaveAttribute('aria-disabled', 'false');
    expect(start).toHaveAttribute('aria-pressed', 'false');
    expect(start).toHaveTextContent('Start listening');
    fireEvent.click(start);
    await settle();
    expect(state()).toHaveTextContent('● Capturing · Line in');
    expect(state()).toHaveClass('ok');
    const meters = card().querySelectorAll('meter');
    expect(meters.length).toBeGreaterThan(0);
    for (const meter of meters) {
      expect(meter).toHaveAttribute('min', '0');
      expect(meter).toHaveAttribute('max', '1');
    }
    const stop = screen.getByRole('button', {
      name: 'Stop listening to Main audio',
    });
    expect(stop).toHaveAttribute('aria-pressed', 'true');
    expect(stop).toHaveTextContent('Stop listening');
    const sink = fake.sinks.get('d1')!;
    for (let time = 0; time < 200; time += 10) {
      sink.frame({ time, level: 0, low: 0, mid: 0, high: 0, flux: 1 });
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
    const level = () => Number(meters[0]!.getAttribute('value'));
    expect(level()).toBeGreaterThan(0);
    fireEvent.click(stop);
    expect(fake.stopped()).toBe(1);
    expect(state()).toHaveTextContent('○ Stopped');
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(level()).toBe(0);
  });

  it('shows a paired device that is absent now', async () => {
    stubDevices([{ deviceId: 'd1', label: 'Line in' }]);
    await setup({ paired: { kind: 'device', deviceId: 'gone', label: 'Old' } });
    expect(screen.getByRole('combobox', { name: 'Source' })).toHaveValue(
      'device:gone',
    );
    expect(screen.getByRole('combobox', { name: 'Source' })).toHaveTextContent(
      'Paired device (not connected now)',
    );
  });

  it('renames an input from its menu: Enter saves, Escape keeps the old name', async () => {
    stubDevices([]);
    const { menu, inputs } = await setup();
    menu('Main audio', 'Rename');
    const name = screen.getByRole('textbox', { name: 'Name of Main audio' });
    expect(name).toHaveFocus();
    fireEvent.change(name, { target: { value: 'DJ mixer' } });
    fireEvent.keyDown(name, { key: 'Enter' });
    expect(inputs()[0]?.name).toBe('DJ mixer');
    expect(screen.queryByRole('textbox', { name: /^Name of/ })).toBeNull();
    expect(screen.getByRole('heading', { name: 'DJ mixer' })).toBeVisible();
    menu('DJ mixer', 'Rename');
    const again = screen.getByRole('textbox', { name: 'Name of DJ mixer' });
    fireEvent.change(again, { target: { value: 'Other' } });
    fireEvent.keyDown(again, { key: 'Escape' });
    expect(inputs()[0]?.name).toBe('DJ mixer');
    expect(screen.queryByRole('textbox', { name: /^Name of/ })).toBeNull();
  });

  it('ends a renaming left without a change, and keeps an empty name out', async () => {
    stubDevices([]);
    const { menu, inputs } = await setup();
    menu('Main audio', 'Rename');
    const name = screen.getByRole('textbox', { name: 'Name of Main audio' });
    fireEvent.change(name, { target: { value: '  ' } });
    fireEvent.keyDown(name, { key: 'Enter' });
    expect(screen.getByRole('alert')).toHaveTextContent(/name/i);
    fireEvent.blur(name);
    expect(inputs()[0]?.name).toBe('Main audio');
    expect(screen.queryByRole('textbox', { name: /^Name of/ })).toBeNull();
  });

  it('sets the boost by typing or by the slider, and a double click on the slider resets it', async () => {
    stubDevices([]);
    const { inputs, store } = await setup();
    const typed = screen.getByRole('textbox', { name: 'Boost' });
    fireEvent.change(typed, { target: { value: '-6' } });
    fireEvent.keyDown(typed, { key: 'Enter' });
    expect(inputs()[0]?.gain).toBe(-6);
    const slider = screen.getByRole('slider', { name: 'Boost' });
    expect(slider).toHaveAttribute('min', '-24');
    expect(slider).toHaveAttribute('max', '24');
    fireEvent.change(slider, { target: { value: '3' } });
    fireEvent.change(slider, { target: { value: '9' } });
    expect(inputs()[0]?.gain).toBe(9);
    const steps = store.getState().undoStack.length;
    fireEvent.doubleClick(slider);
    expect(inputs()[0]?.gain).toBe(0);
    expect(store.getState().undoStack).toHaveLength(steps + 1);
    fireEvent.change(typed, { target: { value: '4' } });
    fireEvent.keyDown(typed, { key: 'Enter' });
    fireEvent.doubleClick(typed);
    fireEvent.doubleClick(screen.getByText('Boost'));
    expect(inputs()[0]?.gain).toBe(4);
  });

  it('adds an input, and deletes an unused one from its menu', async () => {
    stubDevices([]);
    const { inputs, menu, card } = await setup();
    expect(within(card()).getByText('Not used yet.')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: '+ Input' }));
    expect(inputs()).toHaveLength(2);
    expect(
      groupAction(card('Audio 2'), 'Actions for Audio 2', 'Delete'),
    ).toHaveClass('danger');
    menu('Audio 2', 'Delete');
    expect(inputs().map((input) => input.name)).toEqual(['Main audio']);
  });

  it('deletes an input with its reactions after asking; not one the beat clock uses', async () => {
    stubDevices([]);
    const { store, main, inputs } = await setup();
    const layer = store.getState().project.scenes[0]!.layers[0]!;
    act(() => {
      store.commit(
        addReaction(
          layer.id,
          newReaction(
            sequentialIds(60)() as ReactionId,
            { owner: layer.id, key: 'opacity' },
            main,
          ),
        ),
      );
    });
    expect(screen.getByText('Used by 1 reaction.')).toBeVisible();
    const remove = () =>
      groupAction(document.body, 'Actions for Main audio', 'Delete');
    const reactions = () =>
      store.getState().project.scenes[0]!.layers[0]!.reactions;
    fireEvent.click(remove());
    const question = screen.getByRole('dialog', { name: 'Delete Main audio?' });
    expect(question).toHaveTextContent('Also removes 1 reaction.');
    fireEvent.click(within(question).getByRole('button', { name: 'Cancel' }));
    expect(inputs()).toHaveLength(1);
    fireEvent.click(remove());
    fireEvent.click(
      within(
        screen.getByRole('dialog', { name: 'Delete Main audio?' }),
      ).getByRole('button', { name: 'Delete' }),
    );
    expect(inputs()).toHaveLength(0);
    expect(reactions()).toEqual([]);
    act(() => {
      store.undo();
    });
    expect(inputs()).toHaveLength(1);
    expect(reactions()).toHaveLength(1);
    act(() => {
      store.commit(setBeatSource('audio', main));
    });
    expect(
      screen.getByText('Used by 1 reaction and the beat clock.'),
    ).toBeVisible();
    const blocked = remove();
    expect(blocked).toHaveAttribute('aria-disabled', 'true');
    expect(blocked).toHaveAccessibleDescription(
      'The beat clock listens to it. Choose another input for the beat clock first.',
    );
    fireEvent.click(blocked);
    expect(
      screen.queryByRole('dialog', { name: 'Delete Main audio?' }),
    ).toBeNull();
    expect(inputs()).toHaveLength(1);
  });

  it('On Air: nothing starts listening from here, and the button says why', async () => {
    stubDevices([]);
    const { fake } = await setup({ paired: system, onAir: true });
    const start = screen.getByRole('button', {
      name: 'Start listening to Main audio',
    });
    expect(start).toHaveAttribute('aria-disabled', 'true');
    expect(start).toHaveAccessibleDescription(
      'Off Air only: leave On Air to start listening.',
    );
    expect(start).toHaveAttribute(
      'data-tip',
      'Off Air only: leave On Air to start listening.',
    );
    fireEvent.click(start);
    await settle();
    expect(fake.sinks.size).toBe(0);
  });

  it('Off Air, a paired input starts with no reason shown', async () => {
    stubDevices([]);
    await setup({ paired: system });
    const start = screen.getByRole('button', {
      name: 'Start listening to Main audio',
    });
    expect(start).not.toHaveAttribute('data-tip');
    expect(start).not.toHaveAccessibleDescription();
    expect(
      screen.queryByText('Off Air only: leave On Air to start listening.'),
    ).toBeNull();
  });

  it('On Air: the source list is off, a refused edit says why, and Stop listening still works', async () => {
    stubDevices([{ deviceId: 'd1', label: 'Line in' }]);
    const { store, inputs, fake, audio, main } = await setup({
      paired: system,
      onAir: true,
    });
    await act(async () => {
      await audio.start(main);
    });
    store.setGuard(onAirGuard({ editing: 'locked', liveEdit: [] }));
    expect(screen.getByRole('combobox', { name: 'Source' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '+ Input' }));
    expect(inputs()).toHaveLength(1);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Off Air only: leave On Air to change this.',
    );
    expect(fake.sinks.size).toBe(1);
    const stop = screen.getByRole('button', {
      name: 'Stop listening to Main audio',
    });
    expect(stop).toHaveAttribute('aria-disabled', 'false');
    expect(stop).not.toHaveAttribute('data-tip');
    fireEvent.click(stop);
    expect(fake.stopped()).toBe(1);
  });

  it('leaves the source list on Off Air', async () => {
    stubDevices([]);
    await setup();
    expect(screen.getByRole('combobox', { name: 'Source' })).toBeEnabled();
  });
});

describe('audio texts and meters', () => {
  it('names each input state', () => {
    expect(stateText(undefined)).toBe('Not paired');
    expect(stateText({ state: 'stopped' })).toBe('Stopped');
    expect(stateText({ state: 'starting' })).toBe('Starting…');
    expect(stateText({ state: 'capturing', label: 'Mic' })).toBe(
      'Capturing · Mic',
    );
    expect(stateText({ state: 'failed', problem: 'permission' })).toBe(
      'Failed · Permission denied',
    );
    expect(stateText({ state: 'failed', problem: 'disconnected' })).toBe(
      'Disconnected',
    );
  });

  it('gives each state a shape and a tone, never a color alone', () => {
    expect(stateLook({ state: 'capturing', label: 'Mic' })).toEqual({
      shape: '●',
      tone: 'ok',
    });
    expect(stateLook({ state: 'failed', problem: 'permission' })).toEqual({
      shape: '!',
      tone: 'problem',
    });
    expect(stateLook({ state: 'stopped' })).toEqual({ shape: '○', tone: '' });
    expect(stateLook({ state: 'starting' })).toEqual({ shape: '○', tone: '' });
    expect(stateLook(undefined)).toEqual({ shape: '○', tone: '' });
  });

  it('says what uses an input, or nothing', () => {
    expect(usesText({ reactions: 2, beatClock: false })).toBe('2 reactions');
    expect(usesText({ reactions: 1, beatClock: false })).toBe('1 reaction');
    expect(usesText({ reactions: 0, beatClock: true })).toBe('the beat clock');
    expect(usesText({ reactions: 3, beatClock: true })).toBe(
      '3 reactions and the beat clock',
    );
    expect(usesText({ reactions: 0, beatClock: false })).toBeUndefined();
  });

  it('says why an input cannot start listening', () => {
    expect(startRefusal(undefined, false)).toBe('unpaired');
    expect(startRefusal({ state: 'unpaired' }, true)).toBe('unpaired');
    expect(startRefusal({ state: 'stopped' }, true)).toBe('onair');
    expect(startRefusal({ state: 'stopped' }, false)).toBeUndefined();
    expect(
      startRefusal({ state: 'failed', problem: 'permission' }, false),
    ).toBeUndefined();
  });

  it('offers system audio on Windows only', () => {
    expect(systemAudioAvailable('Mozilla/5.0 (Windows NT 10.0; Win64)')).toBe(
      true,
    );
    expect(
      systemAudioAvailable('Mozilla/5.0 (Macintosh; Intel Mac OS X)'),
    ).toBe(false);
  });

  it('rises at once and falls back slowly', () => {
    const shown = { level: 0.8, low: 0.2, mid: 0, high: 0 };
    const frame = { time: 0, level: 0.1, low: 0.9, mid: 0, high: 0, flux: 0 };
    expect(meterReading(shown, frame, 100)).toEqual({
      level: 0.65,
      low: 0.9,
      mid: 0,
      high: 0,
    });
    expect(meterReading(shown, frame, -5).level).toBe(0.8);
  });
});

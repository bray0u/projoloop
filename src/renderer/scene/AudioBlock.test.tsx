import { act, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { addAudioInput } from '../../domain/audio-edits';
import type { AudioInputId } from '../../domain/definitions/audio';
import { createNewProject } from '../../domain/new-project';
import { createProjectStore } from '../../domain/project-store';
import { sequentialIds } from '../../domain/test-ids';
import { createAudioRuntime } from '../audio/audio-runtime';
import { createGlobalClock } from '../audio/global-clock';
import {
  fakeCapturer,
  openTab,
  quietPairingApi,
  renderScene,
} from '../test-kit';
import { AudioBlock, beatFill, type HeldAudio } from './AudioBlock';
import { pictureRoom } from './PreviewColumn';

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

async function setup(
  options: { on?: boolean; audio?: boolean; held?: HeldAudio } = {},
) {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const main = store.getState().project.audioInputs[0]!.id;
  store.commit(addAudioInput(sequentialIds(50)() as AudioInputId));
  const api = quietPairingApi();
  await api.pairAudio(main, { kind: 'system' });
  const fake = fakeCapturer();
  const audio = createAudioRuntime({ store, api, capture: fake.capture });
  const clock = createGlobalClock({ store });
  const view = render(
    <AudioBlock
      store={store}
      audio={options.audio === false ? undefined : audio}
      clock={clock}
      on={options.on ?? true}
      held={options.held}
    />,
  );
  await settle();
  const block = () => screen.getByRole('region', { name: 'Audio' });
  const line = (name: string) => within(block()).getByRole('meter', { name });
  const loud = () => {
    act(() => {
      fake.sinks.get('system')?.frame({
        time: 1,
        level: 0,
        low: -1000,
        mid: -1000,
        high: -1000,
        flux: 0,
      });
    });
  };
  return { store, audio, clock, fake, main, view, block, line, loud };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('the audio block under the preview', () => {
  it('shows the beat first, then each input with its four readings', async () => {
    const { block } = await setup();
    const names = [...block().querySelectorAll('.audio-entry-name')].map(
      (entry) => entry.textContent,
    );
    expect(names).toEqual(['Beat clock', 'Main audio', 'Audio 2']);
    expect(
      within(block())
        .getAllByRole('meter')
        .map((meter) => meter.getAttribute('aria-label')),
    ).toEqual([
      'Beat',
      'Bar',
      'Level of Main audio',
      'Low of Main audio',
      'Mid of Main audio',
      'High of Main audio',
      'Level of Audio 2',
      'Low of Audio 2',
      'Mid of Audio 2',
      'High of Audio 2',
    ]);
  });

  it('has no control: starting an input and its boost stay in Settings', async () => {
    const { block } = await setup();
    expect(within(block()).queryAllByRole('button')).toEqual([]);
    expect(within(block()).queryAllByRole('slider')).toEqual([]);
  });

  it('shows a stopped input with a muted name, empty lines, and its state as the dot’s tooltip', async () => {
    const { block, line } = await setup();
    expect(within(block()).getByText('Main audio')).toHaveClass('muted');
    expect(line('Level of Main audio')).toHaveAttribute('aria-valuenow', '0');
    expect(line('Level of Main audio')).toHaveAttribute('aria-valuemin', '0');
    const dot = (name: string) => within(block()).getByRole('img', { name });
    expect(dot('Stopped')).not.toHaveClass('on');
    expect(dot('Not paired')).toBeInTheDocument();
  });

  it('fills an input’s lines as far as it reads, while it captures', async () => {
    const { audio, main, block, line, loud } = await setup();
    await act(() => audio.start(main));
    expect(within(block()).getByText('Main audio')).not.toHaveClass('muted');
    expect(
      within(block()).getByRole('img', { name: 'Capturing · System audio' }),
    ).toHaveClass('on');
    loud();
    await vi.waitFor(() => {
      expect(line('Level of Main audio')).toHaveAttribute(
        'aria-valuenow',
        '100',
      );
    });
    expect(line('Level of Main audio').firstElementChild).toHaveStyle({
      width: '100%',
    });
    expect(line('Low of Main audio')).toHaveAttribute('aria-valuenow', '0');
    expect(line('Level of Audio 2')).toHaveAttribute('aria-valuenow', '0');
  });

  it('redraws nothing while Prepare is hidden', async () => {
    const { audio, main, line, loud } = await setup({ on: false });
    const frames = vi.spyOn(window, 'requestAnimationFrame');
    await act(() => audio.start(main));
    loud();
    await settle();
    expect(frames).not.toHaveBeenCalled();
    expect(line('Level of Main audio')).toHaveAttribute('aria-valuenow', '0');
    expect(line('Beat')).toHaveAttribute('aria-valuenow', '0');
    expect(line('Bar')).toHaveAttribute('aria-valuenow', '0');
    frames.mockRestore();
  });

  it('draws the Beat line on every display frame, full on the beat, then falling', async () => {
    const draws: FrameRequestCallback[] = [];
    const frames = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((draw) => draws.push(draw));
    const { clock, line } = await setup({ audio: false });
    const position = vi.spyOn(clock, 'position');
    position.mockReturnValue(8);
    act(() => {
      draws.at(-1)?.(0);
    });
    expect(line('Beat')).toHaveAttribute('aria-valuenow', '100');
    position.mockReturnValue(8.75);
    act(() => {
      draws.at(-1)?.(16);
    });
    expect(line('Beat')).toHaveAttribute('aria-valuenow', '25');
    expect(line('Beat').firstElementChild).toHaveStyle({ width: '25%' });
    frames.mockRestore();
  });

  it('draws the Bar line on every display frame, empty at each bar, filling over it', async () => {
    const draws: FrameRequestCallback[] = [];
    const frames = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((draw) => draws.push(draw));
    const { clock, line } = await setup({ audio: false });
    const position = vi.spyOn(clock, 'position');
    position.mockReturnValue(8);
    act(() => {
      draws.at(-1)?.(0);
    });
    expect(line('Bar')).toHaveAttribute('aria-valuenow', '0');
    position.mockReturnValue(11);
    act(() => {
      draws.at(-1)?.(16);
    });
    expect(line('Bar')).toHaveAttribute('aria-valuenow', '75');
    expect(line('Bar').firstElementChild).toHaveStyle({ width: '75%' });
    frames.mockRestore();
  });

  it('paused: holds the readings of the press and shows the paused beat', async () => {
    const frames = vi.spyOn(window, 'requestAnimationFrame');
    const main = createProjectStore(
      createNewProject(sequentialIds()),
    ).getState().project.audioInputs[0]!.id;
    const { audio, line, loud } = await setup({
      held: {
        beat: 3.5,
        readings: { [main]: { level: 0.6, low: 0.2, mid: 0, high: 0 } },
      },
    });
    await act(() => audio.start(main));
    loud();
    await settle();
    expect(line('Beat')).toHaveAttribute('aria-valuenow', '50');
    expect(line('Bar')).toHaveAttribute('aria-valuenow', '88');
    expect(line('Level of Main audio')).toHaveAttribute('aria-valuenow', '60');
    expect(line('Low of Main audio')).toHaveAttribute('aria-valuenow', '20');
    expect(line('Level of Audio 2')).toHaveAttribute('aria-valuenow', '0');
    expect(frames).not.toHaveBeenCalled();
    frames.mockRestore();
  });

  it('shows the beat alone before the audio inputs are there', async () => {
    const { block } = await setup({ audio: false });
    expect(
      within(block())
        .getAllByRole('meter')
        .map((meter) => meter.getAttribute('aria-label')),
    ).toEqual(['Beat', 'Bar']);
  });

  it('stops drawing when it goes away', async () => {
    const cancel = vi.spyOn(window, 'cancelAnimationFrame');
    const { view } = await setup();
    view.unmount();
    expect(cancel).toHaveBeenCalled();
    cancel.mockRestore();
  });
});

describe('the audio block of a paused preview', () => {
  it('holds the meters of the press and shows the paused beat', async () => {
    const api = quietPairingApi();
    const fake = fakeCapturer();
    const main = createNewProject(sequentialIds()).audioInputs[0]!.id;
    await api.pairAudio(main, { kind: 'system' });
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {
          return undefined;
        }
        disconnect() {
          return undefined;
        }
      },
    );
    const view = renderScene({
      select: 'layer',
      clock: true,
      audio: (store) =>
        createAudioRuntime({ store, api, capture: fake.capture }),
    });
    await act(() => view.audio!.start(main));
    const level = () =>
      within(screen.getByRole('region', { name: 'Audio' })).getByRole('meter', {
        name: 'Level of Main audio',
      });
    const frame = (time: number, level: number) => {
      act(() => {
        fake.sinks.get('system')?.frame({
          time,
          level,
          low: -1000,
          mid: -1000,
          high: -1000,
          flux: 0,
        });
      });
    };
    frame(1, 0);
    await vi.waitFor(() => {
      expect(level()).toHaveAttribute('aria-valuenow', '100');
    });
    const sceneId = view.store.getState().project.scenes[0]!.id;
    act(() => {
      view.session.inspect({ sceneId, beat: 2.5 });
    });
    frame(1001, -1000);
    await settle();
    expect(level()).toHaveAttribute('aria-valuenow', '100');
    expect(
      within(screen.getByRole('region', { name: 'Audio' })).getByRole('meter', {
        name: 'Beat',
      }),
    ).toHaveAttribute('aria-valuenow', '50');
  });

  it('holds what was heard while the Timeline hid the block, and opens on the press', async () => {
    const api = quietPairingApi();
    const fake = fakeCapturer();
    const main = createNewProject(sequentialIds()).audioInputs[0]!.id;
    await api.pairAudio(main, { kind: 'system' });
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {
          return undefined;
        }
        disconnect() {
          return undefined;
        }
      },
    );
    const view = renderScene({
      select: 'layer',
      clock: true,
      audio: (store) =>
        createAudioRuntime({ store, api, capture: fake.capture }),
    });
    await act(() => view.audio!.start(main));
    openTab('Timeline');
    expect(screen.queryByRole('region', { name: 'Audio' })).toBeNull();
    act(() => {
      fake.sinks.get('system')?.frame({
        time: 1,
        level: 0,
        low: -1000,
        mid: -1000,
        high: -1000,
        flux: 0,
      });
    });
    const sceneId = view.store.getState().project.scenes[0]!.id;
    act(() => {
      view.session.inspect({ sceneId, beat: 2.5 });
    });
    openTab('Layer');
    await settle();
    expect(
      within(screen.getByRole('region', { name: 'Audio' })).getByRole('meter', {
        name: 'Level of Main audio',
      }),
    ).toHaveAttribute('aria-valuenow', '100');
  });
});

describe('the Beat line', () => {
  it('is full on the beat and empties until the next one', () => {
    expect(beatFill(4)).toBe(1);
    expect(beatFill(4.25)).toBe(0.75);
    expect(beatFill(0.5)).toBe(0.5);
  });
});

describe('the picture’s room in the preview column', () => {
  it('takes the column’s width inside the well, at the scene’s shape', () => {
    expect(pictureRoom({ width: 480, height: 900 }, 16 / 9)).toEqual({
      width: 462,
      height: 462 / (16 / 9),
    });
  });

  it('stops at half the column’s height: a tall scene is fitted inside', () => {
    expect(pictureRoom({ width: 480, height: 900 }, 9 / 16)).toEqual({
      width: 462,
      height: 450,
    });
  });

  it('is unknown until the column is measured', () => {
    expect(pictureRoom({ width: 0, height: 0 }, 16 / 9)).toBeUndefined();
    expect(pictureRoom({ width: 480, height: 0 }, 16 / 9)).toBeUndefined();
    expect(pictureRoom({ width: 18, height: 900 }, 16 / 9)).toBeUndefined();
  });

  it('is known from the first pixel of room', () => {
    expect(pictureRoom({ width: 19, height: 900 }, 1)).toEqual({
      width: 1,
      height: 1,
    });
    expect(pictureRoom({ width: 480, height: 1 }, 1)).toEqual({
      width: 462,
      height: 0.5,
    });
  });
});

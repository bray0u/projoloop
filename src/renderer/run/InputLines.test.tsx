import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStore } from 'zustand/vanilla';
import type { ScreenSurface, ScreenSurfaceCard } from '../../domain/bridge';
import type { PreflightResult } from '../../domain/preflight';
import type { SourceId } from '../../domain/project';
import type { ScreenPicks } from '../media/screen-picks';
import { chooseIn, lineNames, linesOf } from '../test-kit';
import { InputLines } from './InputLines';
import type { Captures } from './services';

const cam = 'cam' as SourceId;
const shot = 'shot' as SourceId;

const line = (
  name: string,
  condition: PreflightResult['condition'],
  pick?: PreflightResult['pick'],
): PreflightResult => ({
  level: 'critical',
  scope: { kind: 'inputs' },
  condition,
  values: { name, scene: 'Scene 1' },
  repair: 'prepare',
  ...(pick ? { pick } : {}),
});

const surfaces: ScreenSurfaceCard[] = [
  { id: 'w1', name: 'Slides', kind: 'window', own: false, thumbnail: '' },
];

function captures({ paired }: { paired?: string } = { paired: 'gone' }) {
  const cameras: [SourceId, string][] = [];
  const screens: [SourceId, ScreenSurface][] = [];
  const value: Captures = {
    runtime: {
      pickCamera: (sourceId, deviceId) => {
        cameras.push([sourceId, deviceId]);
        return Promise.resolve();
      },
      cameraPairing: () => Promise.resolve(paired),
      pickScreen: (sourceId, surface) => {
        screens.push([sourceId, surface]);
      },
      screens: createStore<ScreenPicks>(() => ({})),
    },
    api: { screenSurfaces: () => Promise.resolve(surfaces) },
  };
  return { value, cameras, screens };
}

beforeEach(() => {
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      enumerateDevices: () =>
        Promise.resolve([
          { kind: 'videoinput', deviceId: 'd1', label: 'Desk cam' },
        ]),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    },
  });
});

afterEach(() => {
  Reflect.deleteProperty(navigator, 'mediaDevices');
});

describe('Show health’s input lines', () => {
  const results = [
    line('Webcam', 'preflight.content.failed', {
      kind: 'camera',
      sourceId: cam,
      layer: 'Webcam',
    }),
    line('Slides', 'preflight.content.inactive', {
      kind: 'screen',
      sourceId: shot,
      layer: 'Slides',
    }),
    line('Clip', 'preflight.content.failed'),
  ];

  it('gives each line its own row, and Pick… only to a capture to pick', () => {
    render(<InputLines results={results} captures={captures().value} />);
    const rows = screen.getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual([
      'Webcam in Scene 1 failed.Pick…',
      'Slides in Scene 1 is not running.Pick…',
      'Clip in Scene 1 failed.',
    ]);
  });

  it('offers no Pick… without the captures', () => {
    render(<InputLines results={results} captures={undefined} />);
    expect(screen.queryByRole('button', { name: 'Pick…' })).toBeNull();
  });

  it('picks a camera in its dialog, which closes at once', async () => {
    const kit = captures();
    render(<InputLines results={results} captures={kit.value} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Pick…' })[0]!);
    const dialog = screen.getByRole('dialog', {
      name: 'Pick a camera: Webcam',
    });
    const list = within(dialog).getByRole('combobox', { name: 'Camera' });
    await vi.waitFor(() => {
      expect(lineNames(list)).toEqual([
        'Paired camera (not connected now)',
        'Desk cam',
      ]);
    });
    chooseIn(list, 'd1');
    await act(async () => {
      await Promise.resolve();
    });
    expect(kit.cameras).toEqual([[cam, 'd1']]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('picks the paired camera again once it is back', async () => {
    const kit = captures({ paired: 'd1' });
    render(<InputLines results={results} captures={kit.value} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Pick…' })[0]!);
    const list = within(screen.getByRole('dialog')).getByRole('combobox', {
      name: 'Camera',
    });
    await vi.waitFor(() => {
      expect(list).toHaveTextContent('Desk cam');
    });
    chooseIn(list, 'd1');
    await act(async () => {
      await Promise.resolve();
    });
    expect(kit.cameras).toEqual([[cam, 'd1']]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows Not paired as a line not to pick for a camera never paired', async () => {
    render(<InputLines results={results} captures={captures({}).value} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Pick…' })[0]!);
    const list = within(screen.getByRole('dialog')).getByRole('combobox', {
      name: 'Camera',
    });
    await vi.waitFor(() => {
      expect(linesOf(list)).toEqual([
        { name: 'Not paired', off: true },
        { name: 'Desk cam', off: false },
      ]);
    });
  });

  it('closes the camera dialog on Cancel, picking nothing', () => {
    const kit = captures();
    render(<InputLines results={results} captures={kit.value} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Pick…' })[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(kit.cameras).toEqual([]);
  });

  it('picks a screen in Choose a surface', async () => {
    const kit = captures();
    render(<InputLines results={results} captures={kit.value} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Pick…' })[1]!);
    fireEvent.click(await screen.findByRole('button', { name: /^Slides/ }));
    expect(kit.screens).toEqual([
      [shot, { id: 'w1', name: 'Slides', kind: 'window' }],
    ]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

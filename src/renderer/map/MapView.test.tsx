import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createStore } from 'zustand/vanilla';
import { createProjectStore } from '../../domain/project-store';
import { activityOf } from '../output/projection-runtime';
import { fakeProjection, laptop, projector } from '../output/test-projection';
import {
  fakeClient,
  groupAction,
  pressGroupAction,
  newProject,
  chooseIn,
  linesOf,
  viewMeasuredInA1920Window,
} from '../test-kit';
import type { ScenePictures } from '../pictures/scene-pictures';
import { addArrangement, dropClips } from '../../domain/arrangement-edits';
import { MapCanvas } from './MapCanvas';
import { focusAfterRemoval, MapView } from './MapView';
import { addMask } from '../../domain/map-edits';
import { MapGuardProvider, type MapGuard } from './map-guard';

class SizedObserver {
  constructor(
    private readonly report: (
      entries: { contentRect: DOMRectReadOnly }[],
    ) => void,
  ) {}
  observe() {
    this.report([
      { contentRect: { width: 800, height: 450 } as DOMRectReadOnly },
    ]);
  }
  disconnect() {
    return undefined;
  }
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', SizedObserver);
  Element.prototype.setPointerCapture = () => undefined;
});

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

async function setup(options: { pictures?: ScenePictures } = {}) {
  const store = createProjectStore(newProject());
  const client = fakeClient();
  const fake = fakeProjection(store, client.client, {
    displays: [laptop, projector],
  });
  render(
    <MapView
      store={store}
      runtime={fake.runtime}
      client={client.client}
      pictures={options.pictures}
    />,
  );
  await settle();
  const arrangement = () => store.getState().project.projectionArrangement;
  const output = arrangement().outputDestinations[0]!.id as string;
  const tree = () => screen.getByRole('navigation', { name: 'Outputs' });
  const inspector = () => screen.getByRole('complementary', { name: 'Map' });
  const bar = () => screen.getByRole('group', { name: 'Output 1' });
  const select = (name: string | RegExp) => {
    fireEvent.click(within(tree()).getByRole('button', { name }));
  };
  const type = (name: string, value: string, inside = inspector()) => {
    const field = within(inside).getByRole('textbox', { name });
    fireEvent.change(field, { target: { value } });
    fireEvent.keyDown(field, { key: 'Enter' });
  };
  const menu = (label: string, action: string) => {
    pressGroupAction(inspector(), label, action);
  };
  const showOutput = (name = 'Output 1') => {
    select(new RegExp(`^${name} ·`));
  };
  const assign = async (displayId: string) => {
    showOutput();
    chooseIn(
      within(inspector()).getByRole('combobox', { name: 'Display' }),
      displayId,
    );
    await settle();
  };
  const corners = () => arrangement().mappingSurfaces[0]!.corners;
  const rows = () =>
    within(tree())
      .getAllByRole('button')
      .map((row) => row.getAttribute('aria-label') ?? row.textContent);
  return {
    ...fake,
    store,
    client,
    arrangement,
    output,
    tree,
    inspector,
    bar,
    select,
    showOutput,
    type,
    menu,
    assign,
    corners,
    rows,
    edits: () => store.getState().undoStack.map((entry) => entry.label),
  };
}

const hints = () =>
  [...document.querySelectorAll('.map-binds .hint')].map(
    (line) => line.textContent,
  );

describe('the Outputs list', () => {
  it('leaves the focus where it is when it opens', async () => {
    await setup();
    expect(document.activeElement).toBe(document.body);
  });

  it('shows each output with its state, then its surfaces with the scene each starts with', async () => {
    const { rows, tree } = await setup();
    expect(rows()).toEqual([
      '+ Output',
      'Output 1 · ○ No display',
      'Surface 1 · Scene 1',
      'Add a surface to Output 1',
      'Draw a mask on Output 1',
    ]);
    const surface = within(tree()).getByRole('button', {
      name: 'Surface 1 · Scene 1',
    });
    expect(surface).toHaveAttribute('aria-pressed', 'true');
    expect(surface).toHaveClass('ink-1');
    expect(
      within(tree()).getByRole('button', { name: /^Output 1/ }),
    ).toHaveAttribute('aria-current', 'true');
    expect(within(tree()).getByText('○ No display')).toHaveClass(
      'state-no-display',
    );
  });

  it('shows the canvas of the output, as an editor monitor of it', async () => {
    const { client } = await setup();
    expect(
      screen.getByRole('img', { name: 'What Output 1 projects' }),
    ).toBeInTheDocument();
    expect(client.calls.targets).toEqual([
      {
        kind: 'output',
        destinationId: expect.any(String) as unknown,
        monitor: true,
      },
    ]);
    expect(hints()).toEqual([
      'Shift+drag: lock the direction',
      'Arrows: 1 px',
      'Shift+arrows: 10 px',
    ]);
  });

  it('adds an output with its surface, selects it, and shows it', async () => {
    const { tree, inspector, rows } = await setup();
    fireEvent.click(within(tree()).getByRole('button', { name: '+ Output' }));
    expect(
      within(inspector()).getByRole('heading', {
        name: 'Surface 2 · Output 2',
      }),
    ).toBeVisible();
    expect(
      within(tree()).getByRole('button', { name: 'Surface 2 · None' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(
      screen.getByRole('img', { name: 'What Output 2 projects' }),
    ).toBeInTheDocument();
    expect(
      within(tree()).getByRole('button', { name: /^Output 1/ }),
    ).toHaveAttribute('aria-current', 'false');
    expect(rows()).toHaveLength(9);
  });

  it('adds a surface under its output, selected, with the next color', async () => {
    const { tree, inspector, arrangement } = await setup();
    fireEvent.click(
      within(tree()).getByRole('button', { name: 'Add a surface to Output 1' }),
    );
    expect(arrangement().mappingSurfaces).toHaveLength(2);
    const added = within(tree()).getByRole('button', {
      name: 'Surface 2 · None',
    });
    expect(added).toHaveAttribute('aria-pressed', 'true');
    expect(added).toHaveClass('ink-2');
    expect(
      within(inspector()).getByRole('heading', {
        name: 'Surface 2 · Output 1',
      }),
    ).toBeVisible();
    expect(screen.getByLabelText('Surface 1: drag to move it')).toHaveClass(
      'map-surface',
      'ink-1',
    );
    expect(screen.getByLabelText('Surface 2: drag to move it')).toHaveClass(
      'ink-2',
      'selected',
    );
  });

  it('selects an output alone from its line, with no handles on the canvas', async () => {
    const { tree, showOutput, inspector, select } = await setup();
    showOutput();
    expect(within(inspector()).getAllByRole('heading', { level: 2 })).toEqual([
      within(inspector()).getByRole('heading', { name: 'Output 1' }),
    ]);
    expect(
      within(tree()).getByRole('button', { name: /^Output 1 ·/ }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(
      within(tree()).getByRole('button', { name: 'Surface 1 · Scene 1' }),
    ).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryAllByRole('button', { name: /corner/ })).toEqual([]);
    select('Surface 1 · Scene 1');
    expect(
      within(inspector()).getByRole('heading', {
        name: 'Surface 1 · Output 1',
      }),
    ).toBeVisible();
    expect(
      within(tree()).getByRole('button', { name: /^Output 1 ·/ }),
    ).toHaveAttribute('aria-pressed', 'false');
  });
});

describe('the output block and projection', () => {
  it('renames the output', async () => {
    const { type, arrangement, inspector, showOutput } = await setup();
    showOutput();
    const block = within(inspector())
      .getByRole('heading', { name: 'Output 1' })
      .closest('section')!;
    type('Name', 'Left wall', block);
    expect(arrangement().outputDestinations[0]?.name).toBe('Left wall');
  });

  it('assigns a display, then starts and stops projecting on it', async () => {
    const { bar, windows, runtime, output, assign, tree } = await setup();
    expect(
      within(bar()).getByText('Assign a display or projector first.'),
    ).toBeVisible();
    const start = within(bar()).getByRole('button', {
      name: 'Start projecting',
    });
    expect(start).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(start);
    expect(windows).toEqual([]);

    await assign(projector.id);
    expect(
      within(tree()).getByRole('button', {
        name: 'Output 1 · ○ Not projecting · EPSON PJ · 1920 × 1080',
      }),
    ).toBeVisible();
    fireEvent.click(
      within(bar()).getByRole('button', { name: 'Start projecting' }),
    );
    expect(activityOf(runtime.getState(), output)).toBe('active');
    expect(
      within(tree()).getByRole('button', {
        name: 'Output 1 · ● Projecting · EPSON PJ · 1920 × 1080',
      }),
    ).toBeVisible();
    expect(within(tree()).getByText('● Projecting')).toHaveClass(
      'state-projecting',
    );
    const stop = within(bar()).getByRole('button', {
      name: 'Projecting · click to stop',
    });
    expect(stop).toHaveAttribute('aria-pressed', 'true');
    expect(stop).toHaveAttribute('aria-disabled', 'false');
    fireEvent.click(stop);
    expect(windows[0]?.closed).toBe(true);
    expect(
      within(bar()).getByRole('button', { name: 'Start projecting' }),
    ).toHaveAttribute('aria-disabled', 'false');
  });

  it('keeps a display used by another output from being chosen', async () => {
    const { inspector, tree, assign, showOutput } = await setup();
    await assign(projector.id);
    fireEvent.click(within(tree()).getByRole('button', { name: '+ Output' }));
    showOutput('Output 2');
    const lines = linesOf(
      within(inspector()).getByRole('combobox', { name: 'Display' }),
    );
    expect(lines).toContainEqual({
      name: 'EPSON PJ · 1920 × 1080 (used by Output 1)',
      off: true,
    });
    expect(lines).toContainEqual({
      name: 'Built-in display · 1920 × 1200 (editor)',
      off: false,
    });
  });

  it('says a display is not connected, then Ready to review when it is back', async () => {
    const { bar, displaysChange, assign, tree } = await setup();
    await assign(projector.id);
    fireEvent.click(
      within(bar()).getByRole('button', { name: 'Start projecting' }),
    );
    act(() => {
      displaysChange([laptop]);
    });
    expect(
      within(tree()).getByRole('button', {
        name: 'Output 1 · ✕ Display not connected · EPSON PJ is not connected',
      }),
    ).toBeVisible();
    act(() => {
      displaysChange([laptop, projector]);
    });
    const line = within(tree()).getByRole('button', {
      name: 'Output 1 · ◇ Ready to review · EPSON PJ · 1920 × 1080 · EPSON PJ is back. Check it, then start projecting again.',
    });
    expect(line).toHaveTextContent('EPSON PJ is back.');
  });

  it('says Failed, and why, when the projection window does not open', async () => {
    const store = createProjectStore(newProject());
    const client = fakeClient();
    const fake = fakeProjection(store, client.client, {
      displays: [projector],
      openFails: true,
    });
    const output = store.getState().project.projectionArrangement
      .outputDestinations[0]!.id as string;
    await fake.runtime.assign(output, projector);
    render(
      <MapView store={store} runtime={fake.runtime} client={client.client} />,
    );
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Start projecting' }));
    expect(
      screen.getByRole('button', {
        name: 'Output 1 · ! Failed · EPSON PJ · 1920 × 1080 · The projection window did not open.',
      }),
    ).toBeVisible();
  });

  it('keeps a missing assigned display listed, but not choosable, and can unassign', async () => {
    const { inspector, displaysChange, runtime, output, assign } =
      await setup();
    await assign(projector.id);
    act(() => {
      displaysChange([laptop]);
    });
    expect(
      linesOf(within(inspector()).getByRole('combobox', { name: 'Display' })),
    ).toContainEqual({ name: 'EPSON PJ is not connected', off: true });
    await assign('');
    expect(runtime.getState().assignments[output]).toBeUndefined();
  });

  it('turns a test pattern on and off, shown in the list', async () => {
    const { runtime, output, tree, bar } = await setup();
    const pattern = within(bar()).getByRole('group', { name: 'Test pattern' });
    const choice = (name: string) =>
      within(pattern).getByRole('button', { name });
    expect(
      within(pattern)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Off', 'Grid', 'White']);
    expect(choice('Off')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(choice('Grid'));
    expect(runtime.getState().patterns.get(output)).toBe('grid');
    expect(choice('Grid')).toHaveAttribute('aria-pressed', 'true');
    expect(
      within(tree()).getByRole('button', {
        name: 'Output 1 · ○ No display · Test pattern: Grid',
      }),
    ).toHaveTextContent('Test pattern: Grid');
    fireEvent.click(choice('White'));
    expect(runtime.getState().patterns.get(output)).toBe('white');
    fireEvent.click(choice('Off'));
    expect(runtime.getState().patterns.has(output)).toBe(false);
  });

  it('duplicates the output with its surfaces, and shows the copy', async () => {
    const { menu, arrangement, inspector, edits, showOutput } = await setup();
    showOutput();
    menu('Actions for Output 1', 'Duplicate output');
    expect(arrangement().outputDestinations.map((entry) => entry.name)).toEqual(
      ['Output 1', 'Output 1 copy'],
    );
    expect(arrangement().mappingSurfaces).toHaveLength(2);
    expect(arrangement().mappingSurfaces[1]?.outputDestinationId).toBe(
      arrangement().outputDestinations[1]?.id,
    );
    expect(edits()).toEqual(['output.duplicate']);
    expect(
      within(inspector()).getByRole('heading', {
        name: 'Surface 1 copy · Output 1 copy',
      }),
    ).toBeVisible();
  });

  it('deletes the last output: the canvas offers to add one, and takes the focus', async () => {
    const { menu, arrangement, inspector, tree, showOutput } = await setup();
    showOutput();
    menu('Actions for Output 1', 'Delete output');
    expect(arrangement().outputDestinations).toEqual([]);
    expect(within(inspector()).queryByRole('heading')).toBeNull();
    expect(screen.getByText('Add an output to start.')).toBeVisible();
    expect(
      within(tree()).getByRole('button', { name: '+ Output' }),
    ).toHaveFocus();
    const add = screen
      .getAllByRole('button', { name: '+ Output' })
      .find((button) => !tree().contains(button))!;
    fireEvent.click(add);
    expect(arrangement().outputDestinations).toHaveLength(1);
    expect(
      screen.getByRole('img', { name: 'What Output 1 projects' }),
    ).toBeInTheDocument();
  });

  it('deletes one output of two: the first output’s surface is selected and takes the focus', async () => {
    const { menu, arrangement, inspector, tree, showOutput } = await setup();
    fireEvent.click(within(tree()).getByRole('button', { name: '+ Output' }));
    showOutput('Output 2');
    menu('Actions for Output 2', 'Delete output');
    expect(arrangement().outputDestinations).toHaveLength(1);
    expect(
      within(inspector()).getByRole('heading', {
        name: 'Surface 1 · Output 1',
      }),
    ).toBeVisible();
    expect(
      within(tree()).getByRole('button', { name: 'Surface 1 · Scene 1' }),
    ).toHaveFocus();
  });

  it('asks before deleting a surface or an output a clip plays on', async () => {
    const { menu, arrangement, store, tree, showOutput, select } =
      await setup();
    const clips = () => store.getState().project.arrangements[0]!.clips;
    act(() => {
      const project = store.getState().project;
      const main = '00000000-0000-4000-8000-000000000801' as never;
      store.commit(addArrangement(main));
      store.commit(
        dropClips(
          main,
          {
            surfaces: [project.projectionArrangement.mappingSurfaces[0]!.id],
            scene: project.scenes.at(-1)!.id,
            start: 0,
          },
          () => '00000000-0000-4000-8000-000000000802' as never,
        ),
      );
    });
    const answer = (title: string, name: string) => {
      const question = screen.getByRole('dialog', { name: title });
      expect(question).toHaveTextContent(
        'Also removes 1 clip in 1 arrangement.',
      );
      fireEvent.click(within(question).getByRole('button', { name }));
    };
    menu('Actions for Surface 1', 'Delete surface');
    expect(arrangement().mappingSurfaces).toHaveLength(1);
    answer('Delete Surface 1?', 'Cancel');
    expect(arrangement().mappingSurfaces).toHaveLength(1);
    showOutput();
    menu('Actions for Output 1', 'Delete output');
    answer('Delete Output 1?', 'Delete');
    expect(arrangement().outputDestinations).toEqual([]);
    expect(clips()).toEqual([]);
    expect(
      within(tree()).getByRole('button', { name: '+ Output' }),
    ).toHaveFocus();
    act(() => {
      store.undo();
    });
    expect(clips()).toHaveLength(1);
    select('Surface 1 · Scene 1');
    menu('Actions for Surface 1', 'Delete surface');
    answer('Delete Surface 1?', 'Delete');
    expect(arrangement().mappingSurfaces).toEqual([]);
    expect(clips()).toEqual([]);
  });

  it('says an output with no surface cannot show a scene, with the focus on + Surface', async () => {
    const { menu, inspector, tree, arrangement } = await setup();
    menu('Actions for Surface 1', 'Delete surface');
    expect(arrangement().mappingSurfaces).toEqual([]);
    expect(within(inspector()).getByText(/has no surface/)).toBeVisible();
    expect(
      within(tree()).queryByRole('button', { name: 'Surface 1 · Scene 1' }),
    ).toBeNull();
    expect(
      within(tree()).getByRole('button', { name: 'Add a surface to Output 1' }),
    ).toHaveFocus();
    expect(
      within(inspector()).getByRole('heading', { name: 'Output 1' }),
    ).toBeVisible();
  });
});

describe('the render size', () => {
  const slider = (inspector: HTMLElement, name: string) =>
    within(inspector).getByRole('slider', { name });
  const chain = (inspector: HTMLElement) =>
    within(
      within(inspector).getByRole('group', { name: 'Render size' }),
    ).getByRole('button');
  const output = (store: ReturnType<typeof createProjectStore>) =>
    store.getState().project.projectionArrangement.outputDestinations[0]!;

  it('is 1920 × 1080 with no display, up to 8K, the shape kept', async () => {
    const { inspector, showOutput } = await setup();
    showOutput();
    expect(slider(inspector(), 'Width (px)')).toHaveValue('1920');
    expect(slider(inspector(), 'Width (px)')).toHaveAttribute('max', '7680');
    expect(slider(inspector(), 'Height (px)')).toHaveValue('1080');
    expect(slider(inspector(), 'Height (px)')).toHaveAttribute('max', '4320');
    expect(slider(inspector(), 'Height (px)')).toHaveAttribute('min', '64');
    expect(chain(inspector())).toHaveAttribute('aria-pressed', 'true');
    expect(chain(inspector())).toHaveAccessibleName(
      'Keep the display’s shape (16:9)',
    );
  });

  it('is its display’s resolution, and typing one side sets the other', async () => {
    const { inspector, assign, type, store, edits } = await setup();
    await assign(laptop.id);
    expect(slider(inspector(), 'Width (px)')).toHaveAttribute('max', '1920');
    expect(slider(inspector(), 'Height (px)')).toHaveValue('1200');
    expect(chain(inspector())).toHaveAccessibleName(
      'Keep the display’s shape (8:5)',
    );
    type('Width (px)', '960');
    expect(output(store).renderSize).toEqual({ width: 960, height: 600 });
    expect(edits()).toEqual(['output.render.size']);
    fireEvent.doubleClick(within(inspector()).getByText('Width'));
    expect(output(store)).not.toHaveProperty('renderSize');
    expect(slider(inspector(), 'Width (px)')).toHaveValue('1920');
  });

  it('types each side apart with the chain off', async () => {
    const { inspector, assign, type, store, edits } = await setup();
    await assign(projector.id);
    fireEvent.click(chain(inspector()));
    expect(chain(inspector())).toHaveAttribute('aria-pressed', 'false');
    expect(output(store).keepShape).toBe(false);
    type('Height (px)', '540');
    expect(output(store).renderSize).toEqual({ width: 1920, height: 540 });
    expect(edits()).toEqual(['output.render.shape', 'output.render.size']);
    const frame = document.querySelector<HTMLElement>('.map-frame')!;
    expect(frame.style.width).toBe('800px');
    expect(frame.style.height).toBe('225px');
  });

  it('takes a slider drag as one Undo step', async () => {
    const { inspector, showOutput, store, edits } = await setup();
    showOutput();
    const width = slider(inspector(), 'Width (px)');
    fireEvent.change(width, { target: { value: '1500' } });
    fireEvent.change(width, { target: { value: '1280' } });
    fireEvent.pointerUp(width);
    expect(output(store).renderSize).toEqual({ width: 1280, height: 720 });
    expect(edits()).toEqual(['output.render.size']);
  });

  it('says in the surface’s panel what its scene renders at', async () => {
    const { inspector, assign, select, type } = await setup();
    expect(
      within(inspector()).getByText(
        'Scene 1 renders at 1920 × 1080 for its largest surface.',
      ),
    ).toBeVisible();
    await assign(laptop.id);
    type('Width (px)', '960');
    select('Surface 1 · Scene 1');
    expect(
      within(inspector()).getByText(
        'Scene 1 renders at 960 × 600 for its largest surface.',
      ),
    ).toBeVisible();
    type('Top-right X (px)', '960');
    type('Bottom-right X (px)', '960');
    expect(
      within(inspector()).getByText(
        'Scene 1 renders at 480 × 600 for its largest surface.',
      ),
    ).toBeVisible();
  });
});

describe('the surface block', () => {
  it('moves a corner by its typed value in percent, and resets to full frame', async () => {
    const { type, corners, inspector, edits } = await setup();
    const unit = within(inspector()).getByRole('group', { name: 'Unit' });
    expect(
      within(unit).getByRole('button', { name: 'Percent of the frame' }),
    ).toHaveAttribute('aria-pressed', 'true');
    const pixels = within(unit).getByRole('button', {
      name: 'Pixels of the display',
    });
    expect(pixels).toHaveAttribute('aria-disabled', 'true');
    expect(pixels).toHaveAccessibleDescription(
      'Choose a display to type pixels.',
    );
    type('Top-left X (%)', '10');
    type('Top-left Y (%)', '20');
    expect(corners()[0]).toEqual([0.1, 0.2]);
    const box = within(inspector()).getByRole('textbox', {
      name: 'Top-left X (%)',
    });
    expect(box.parentElement).toHaveTextContent('%');
    const letter = (tip: string) =>
      inspector().querySelector<HTMLElement>(`[data-tip="${tip}"]`)!;
    fireEvent.doubleClick(letter('Top-left Y · Double-click: full frame'));
    expect(corners()[0]).toEqual([0.1, 0]);
    type('Top-right X (%)', '80');
    fireEvent.doubleClick(letter('Top-right X · Double-click: full frame'));
    expect(corners()[1]).toEqual([1, 0]);
    const reset = within(
      within(inspector()).getByRole('group', { name: 'Corners' }),
    ).getByRole('button', { name: 'Reset to full frame' });
    fireEvent.click(reset);
    expect(corners()[0]).toEqual([0, 0]);
    expect(edits()).toEqual([
      'surface.corners',
      'surface.corners',
      'surface.corners',
      'surface.corners',
      'surface.corners',
      'surface.reset',
    ]);
  });

  it('types corners in display pixels once a display is assigned, or in percent', async () => {
    const { type, corners, runtime, output, inspector } = await setup();
    await act(async () => {
      await runtime.assign(output, projector);
    });
    expect(
      within(inspector()).queryByText('Choose a display to type pixels.'),
    ).toBeNull();
    type('Bottom-right X (px)', '960');
    type('Bottom-right Y (px)', '540');
    expect(corners()[2]).toEqual([0.5, 0.5]);
    const unit = within(inspector()).getByRole('group', { name: 'Unit' });
    fireEvent.click(
      within(unit).getByRole('button', { name: 'Percent of the frame' }),
    );
    expect(
      within(inspector()).getByRole('textbox', { name: 'Bottom-right X (%)' }),
    ).toHaveValue('50');
    type('Bottom-right Y (%)', '100');
    expect(corners()[2]).toEqual([0.5, 1]);
    fireEvent.click(
      within(unit).getByRole('button', { name: 'Pixels of the display' }),
    );
    expect(
      within(inspector()).getByRole('textbox', { name: 'Bottom-right Y (px)' }),
    ).toHaveValue('1080');
  });

  it('says the shape is valid, or that crossed corners show nothing', async () => {
    const { type, inspector } = await setup();
    expect(within(inspector()).getByText('The shape is valid.')).toBeVisible();
    type('Top-left X (%)', '150');
    expect(
      within(inspector()).getByText(
        'The corners cross or fold in: this surface shows nothing.',
      ),
    ).toBeVisible();
    expect(within(inspector()).queryByText('The shape is valid.')).toBeNull();
    expect(screen.getByLabelText('Surface 1: drag to move it')).toHaveClass(
      'invalid',
    );
  });

  it('renames the surface', async () => {
    const { type, arrangement, inspector } = await setup();
    const block = within(inspector())
      .getByRole('heading', { name: 'Surface 1 · Output 1' })
      .closest('section')!;
    type('Name', 'Screen', block);
    expect(arrangement().mappingSurfaces[0]?.name).toBe('Screen');
  });

  it('chooses what the surface starts with from the scenes and their pictures', async () => {
    const project = newProject();
    const sceneId = project.scenes[0]!.id as string;
    const pictures = createStore(() => ({
      loaded: true,
      urls: { [sceneId]: 'scene-1.webp' },
      pictured: new Map(),
    })) as unknown as ScenePictures;
    const { inspector, arrangement, tree, edits } = await setup({ pictures });
    const starts = () =>
      within(inspector()).getByRole('combobox', { name: 'Starts with' });
    const button = starts();
    expect(button).toHaveTextContent('Scene 1');
    expect(button.querySelector('img')).toHaveAttribute('src', 'scene-1.webp');
    expect(button.querySelector('img')).toHaveAttribute('draggable', 'false');
    fireEvent.click(button);
    const choices = within(screen.getByRole('listbox')).getAllByRole('option');
    expect(choices.map((entry) => entry.textContent)).toEqual([
      'Scene 1',
      'None',
    ]);
    expect(choices.map((entry) => entry.getAttribute('aria-selected'))).toEqual(
      ['true', 'false'],
    );
    expect(choices[0]!.querySelector('img')).toHaveAttribute(
      'src',
      'scene-1.webp',
    );
    expect(choices[1]!.querySelector('img')).toBeNull();
    expect(choices[1]!.querySelector('.scene-thumb')).not.toBeNull();
    fireEvent.click(choices[0]!);
    expect(edits()).toEqual([]);
    fireEvent.click(starts());
    fireEvent.click(
      within(screen.getByRole('listbox')).getByRole('option', { name: 'None' }),
    );
    expect(arrangement().mappingSurfaces[0]?.scene).toBeNull();
    expect(edits()).toEqual(['surface.scene']);
    expect(
      within(tree()).getByRole('button', { name: 'Surface 1 · None' }),
    ).toBeVisible();
    expect(starts()).toHaveFocus();
    expect(starts()).toHaveTextContent('None');
    expect(
      within(inspector()).getByText(/^Starts with nothing: the surface stays/),
    ).toBeVisible();
    fireEvent.click(starts());
    fireEvent.click(
      within(screen.getByRole('listbox')).getByRole('option', {
        name: 'Scene 1',
      }),
    );
    expect(arrangement().mappingSurfaces[0]?.scene).toBe(sceneId);
    expect(within(inspector()).queryByText(/^Starts with nothing/)).toBeNull();
  });

  it('shows Delete output in the danger color', async () => {
    const { inspector, showOutput } = await setup();
    showOutput();
    expect(
      groupAction(inspector(), 'Actions for Output 1', 'Delete output'),
    ).toHaveClass('danger');
  });

  it('shows Delete surface in the danger color', async () => {
    const { inspector } = await setup();
    expect(
      groupAction(inspector(), 'Actions for Surface 1', 'Delete surface'),
    ).toHaveClass('danger');
  });

  it('sets the opacity by its slider as one Undo step, or by its typed value', async () => {
    const { inspector, arrangement, edits } = await setup();
    const slider = within(inspector()).getByRole('slider', {
      name: 'Opacity (%)',
    });
    expect(slider).toHaveValue('100');
    expect(slider).toHaveAttribute('min', '0');
    expect(slider).toHaveAttribute('max', '100');
    fireEvent.change(slider, { target: { value: '60' } });
    fireEvent.change(slider, { target: { value: '40' } });
    fireEvent.pointerUp(slider);
    expect(arrangement().mappingSurfaces[0]?.opacity).toBe(0.4);
    expect(edits()).toEqual(['surface.opacity']);
    const field = within(inspector()).getByRole('textbox', {
      name: 'Opacity (%)',
    });
    fireEvent.change(field, { target: { value: '25' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(arrangement().mappingSurfaces[0]?.opacity).toBe(0.25);
    fireEvent.change(field, { target: { value: '250' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(within(inspector()).getByRole('alert')).toHaveTextContent(
      'Type 0 to 100.',
    );
  });

  it('duplicates the surface on its output, shifted a little, and selects the copy', async () => {
    const { menu, arrangement, inspector, tree, edits } = await setup();
    menu('Actions for Surface 1', 'Duplicate surface');
    const [first, copy] = arrangement().mappingSurfaces;
    expect(copy).toMatchObject({
      name: 'Surface 1 copy',
      outputDestinationId: first!.outputDestinationId,
      scene: first!.scene,
    });
    expect(copy!.corners[0]).toEqual([0.03, 0.03]);
    expect(edits()).toEqual(['surface.duplicate']);
    expect(
      within(inspector()).getByRole('heading', {
        name: 'Surface 1 copy · Output 1',
      }),
    ).toBeVisible();
    expect(
      within(tree()).getByRole('button', { name: 'Surface 1 copy · Scene 1' }),
    ).toHaveAttribute('aria-pressed', 'true');
    menu('Actions for Surface 1 copy', 'Delete surface');
    expect(arrangement().mappingSurfaces).toHaveLength(1);
    expect(
      groupAction(inspector(), 'Actions for Surface 1', 'Delete surface'),
    ).toHaveFocus();
  });
});

describe('the mesh', () => {
  const points = () => document.querySelectorAll('.map-point');
  const surfaceOf = (store: ReturnType<typeof createProjectStore>) =>
    store.getState().project.projectionArrangement.mappingSurfaces[0]!;

  it('adds points where the picture is, with grid lines and smaller handles', async () => {
    const { type, store, edits, corners, inspector } = await setup();
    expect(points()).toHaveLength(0);
    for (const name of ['Columns', 'Rows']) {
      expect(within(inspector()).getByRole('textbox', { name })).toHaveValue(
        '1',
      );
    }
    expect(hints()).toHaveLength(3);
    type('Columns', '3');
    type('Rows', '2');
    const mesh = surfaceOf(store).mesh!;
    expect(mesh).toMatchObject({ columns: 3, rows: 2 });
    expect(mesh.points).toHaveLength(12);
    expect(mesh.points[1]?.[0]).toBeCloseTo(1 / 3, 9);
    expect(corners()).toEqual([
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]);
    expect(edits()).toEqual(['surface.mesh', 'surface.mesh']);
    expect(points()).toHaveLength(8);
    expect(points()[0]).toHaveAttribute('r', '6');
    expect(
      screen.getByRole('button', { name: /Surface 1, point 2, 1,/ }),
    ).toBeInTheDocument();
    expect(document.querySelectorAll('.map-grid polyline')).toHaveLength(7);
    expect(hints()).toHaveLength(3);
  });

  it('shows a focused point’s X and Y, typed like a corner', async () => {
    const { type, store, inspector, edits } = await setup();
    type('Columns', '2');
    expect(
      within(inspector()).queryByText('Point 2, 1'),
    ).not.toBeInTheDocument();
    fireEvent.focus(
      screen.getByRole('button', { name: /Surface 1, point 2, 1,/ }),
    );
    expect(within(inspector()).getByText('Point 2, 1')).toBeVisible();
    type('Point 2, 1 Y (%)', '10');
    expect(surfaceOf(store).mesh?.points[1]?.[1]).toBeCloseTo(0.1, 9);
    fireEvent.doubleClick(
      inspector().querySelector(
        '[data-tip="Point 2, 1 Y · Double-click: full frame"]',
      )!,
    );
    expect(surfaceOf(store).mesh?.points[1]?.[1]).toBeCloseTo(0, 9);
    type('Point 2, 1 X (%)', '60');
    fireEvent.doubleClick(
      inspector().querySelector(
        '[data-tip="Point 2, 1 X · Double-click: full frame"]',
      )!,
    );
    expect(surfaceOf(store).mesh?.points[1]?.[0]).toBeCloseTo(0.5, 9);
    expect(edits()).toEqual([
      'surface.mesh',
      'surface.mesh',
      'surface.mesh',
      'surface.mesh',
      'surface.mesh',
    ]);
  });

  it('drops a focused point’s fields and the points on crossed corners', async () => {
    const { type, inspector } = await setup();
    type('Columns', '2');
    fireEvent.focus(
      screen.getByRole('button', { name: /Surface 1, point 2, 1,/ }),
    );
    type('Top-left X (%)', '150');
    expect(
      within(inspector()).queryByText('Point 2, 1'),
    ).not.toBeInTheDocument();
    expect(points()).toHaveLength(0);
  });

  it('drops a focused point’s fields when the grid changes', async () => {
    const { type, inspector } = await setup();
    type('Columns', '2');
    fireEvent.focus(
      screen.getByRole('button', { name: /Surface 1, point 2, 2,/ }),
    );
    expect(within(inspector()).getByText('Point 2, 2')).toBeVisible();
    type('Rows', '2');
    expect(
      within(inspector()).queryByText('Point 2, 2'),
    ).not.toBeInTheDocument();
  });

  it('drops the mesh at 1 × 1 and on Reset to full frame', async () => {
    const { type, store, inspector } = await setup();
    type('Columns', '2');
    type('Columns', '1');
    expect(surfaceOf(store)).not.toHaveProperty('mesh');
    type('Rows', '4');
    fireEvent.click(
      within(inspector()).getByRole('button', { name: 'Reset to full frame' }),
    );
    expect(surfaceOf(store)).not.toHaveProperty('mesh');
    expect(points()).toHaveLength(0);
  });
});

describe('a corner letter while the output cannot be aligned', () => {
  it('puts no value back', async () => {
    const store = createProjectStore(newProject());
    const client = fakeClient();
    const fake = fakeProjection(store, client.client, { displays: [laptop] });
    const guard = (onAir: boolean): MapGuard => ({
      onAir,
      live: [],
      enable: () => undefined,
      lock: () => undefined,
      sessions: undefined,
    });
    const view = (onAir: boolean) => (
      <MapGuardProvider value={guard(onAir)}>
        <MapView store={store} runtime={fake.runtime} client={client.client} />
      </MapGuardProvider>
    );
    const { rerender } = render(view(false));
    await settle();
    const field = screen.getByRole('textbox', { name: 'Top-left Y (%)' });
    fireEvent.change(field, { target: { value: '20' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    const corners = () =>
      store.getState().project.projectionArrangement.mappingSurfaces[0]!
        .corners;
    expect(corners()[0]).toEqual([0, 0.2]);
    rerender(view(true));
    fireEvent.doubleClick(
      document.querySelector(
        '[data-tip="Top-left Y · Double-click: full frame"]',
      )!,
    );
    expect(corners()[0]).toEqual([0, 0.2]);
  });
});

describe('focusAfterRemoval', () => {
  it('leaves a focus that is still in Map, and does nothing without a view', async () => {
    const { tree } = await setup();
    const view = screen.getByRole('main');
    const add = within(tree()).getByRole('button', { name: '+ Output' });
    const surface = within(tree()).getByRole('button', {
      name: 'Surface 1 · Scene 1',
    });
    add.focus();
    focusAfterRemoval(view);
    expect(add).toHaveFocus();
    add.blur();
    focusAfterRemoval(null);
    expect(document.body).toHaveFocus();
    focusAfterRemoval(view);
    expect(surface).toHaveFocus();
  });

  it('does nothing when Map has no place for the focus', () => {
    const view = document.createElement('main');
    document.body.append(view);
    focusAfterRemoval(view);
    expect(document.body).toHaveFocus();
    view.remove();
  });
});

describe('the canvas', () => {
  const rect = { left: 0, top: 0, width: 800, height: 450 } as DOMRect;

  it('nudges a corner with the arrow keys and commits the run on leaving', async () => {
    const { corners, edits } = await setup();
    const handle = screen.getByRole('button', {
      name: 'Surface 1, Top-left corner, 0.0%, 0.0%',
    });
    fireEvent.keyDown(handle, { key: 'ArrowRight' });
    fireEvent.keyDown(handle, { key: 'ArrowRight', shiftKey: true });
    expect(corners()[0]).toEqual([0, 0]);
    fireEvent.blur(handle);
    expect(corners()[0][0]).toBeCloseTo(0.011, 9);
    expect(edits()).toEqual(['surface.corners']);
  });

  it('commits a nudge still running when Map closes', async () => {
    const { corners, edits } = await setup();
    fireEvent.keyDown(
      screen.getByRole('button', {
        name: 'Surface 1, Top-left corner, 0.0%, 0.0%',
      }),
      { key: 'ArrowDown' },
    );
    cleanup();
    expect(corners()[0][1]).toBeCloseTo(0.001, 9);
    expect(edits()).toEqual(['surface.corners']);
  });

  it('nudges by one pixel of a display assigned after Map opened', async () => {
    const { corners, assign, select } = await setup();
    await assign(projector.id);
    select('Surface 1 · Scene 1');
    const handle = screen.getByRole('button', {
      name: /^Surface 1, Top-left corner,/,
    });
    fireEvent.keyDown(handle, { key: 'ArrowDown' });
    fireEvent.blur(handle);
    expect(corners()[0][1]).toBeCloseTo(1 / 1080, 9);
  });

  it('drags a corner as one edit, and Escape drops a drag', async () => {
    const { corners, edits } = await setup();
    vi.spyOn(
      HTMLCanvasElement.prototype,
      'getBoundingClientRect',
    ).mockReturnValue(rect);
    const overlay = document.querySelector('svg.map-overlay')!;
    const handle = screen.getByRole('button', {
      name: /Surface 1, Bottom-right corner/,
    });
    fireEvent.pointerDown(handle, { button: 0, clientX: 800, clientY: 450 });
    fireEvent.pointerMove(overlay, { clientX: 600, clientY: 400 });
    expect(
      screen.getByRole('button', { name: /Bottom-right corner, 75.0%, 88.9%/ }),
    ).toBeInTheDocument();
    fireEvent.pointerUp(overlay);
    expect(corners()[2]).toEqual([0.75, 400 / 450]);
    expect(edits()).toEqual(['surface.corners']);

    fireEvent.pointerDown(
      screen.getByRole('button', { name: /Bottom-right corner/ }),
      { button: 0, clientX: 600, clientY: 400 },
    );
    fireEvent.pointerMove(overlay, { clientX: 100, clientY: 100 });
    fireEvent.keyDown(document.querySelector('.map-frame')!, { key: 'Escape' });
    fireEvent.pointerUp(overlay);
    expect(corners()[2]).toEqual([0.75, 400 / 450]);
    expect(edits()).toHaveLength(1);
  });

  it('keeps a Shift+drag on the direction it went furthest', async () => {
    const { corners } = await setup();
    vi.spyOn(
      HTMLCanvasElement.prototype,
      'getBoundingClientRect',
    ).mockReturnValue(rect);
    const overlay = document.querySelector('svg.map-overlay')!;
    fireEvent.pointerDown(
      screen.getByRole('button', { name: /Bottom-right corner/ }),
      { button: 0, clientX: 800, clientY: 450 },
    );
    fireEvent.pointerMove(overlay, {
      clientX: 600,
      clientY: 400,
      shiftKey: true,
    });
    fireEvent.pointerUp(overlay);
    expect(corners()[2]).toEqual([0.75, 1]);
  });

  it('takes Escape in order: a drag, an unsettled nudge, then the pick', async () => {
    const { corners, inspector, edits } = await setup();
    const frame = document.querySelector('.map-frame')!;
    const corner = () =>
      screen.getByRole('button', { name: /Bottom-right corner/ });
    fireEvent.pointerDown(corner(), { button: 0, clientX: 800, clientY: 450 });
    expect(fireEvent.keyDown(frame, { key: 'Escape' })).toBe(false);
    expect(corner()).toBeInTheDocument();
    fireEvent.keyDown(corner(), { key: 'ArrowLeft' });
    fireEvent.keyDown(corner(), { key: 'Escape' });
    expect(corner()).toBeInTheDocument();
    expect(fireEvent.keyDown(corner(), { key: 'Escape' })).toBe(false);
    expect(screen.queryAllByRole('button', { name: /corner/ })).toEqual([]);
    expect(
      within(inspector()).getByRole('heading', { name: 'Output 1' }),
    ).toBeVisible();
    expect(document.querySelector('.map-binds')).toBeNull();
    expect(corners()[2]).toEqual([1, 1]);
    expect(edits()).toEqual([]);
    expect(fireEvent.keyDown(frame, { key: 'Escape' })).toBe(true);
    expect(fireEvent.keyDown(frame, { key: 'a' })).toBe(true);
  });

  it('clears the pick on a press on empty space: the output, or around it', async () => {
    const { select, tree } = await setup();
    const handles = () => screen.queryAllByRole('button', { name: /corner/ });
    const overlay = document.querySelector('svg.map-overlay')!;
    fireEvent.pointerDown(overlay, { button: 2 });
    expect(handles()).toHaveLength(4);
    fireEvent.pointerDown(overlay, { button: 0 });
    expect(handles()).toEqual([]);
    expect(
      within(tree()).getByRole('button', { name: /^Output 1 ·/ }),
    ).toHaveAttribute('aria-pressed', 'true');
    select('Surface 1 · Scene 1');
    expect(handles()).toHaveLength(4);
    fireEvent.pointerDown(document.querySelector('.map-stage')!, { button: 0 });
    expect(handles()).toEqual([]);
  });

  it('drags the whole surface by its body, selecting it', async () => {
    const { corners, inspector, tree } = await setup();
    fireEvent.click(
      within(tree()).getByRole('button', { name: 'Add a surface to Output 1' }),
    );
    vi.spyOn(
      HTMLCanvasElement.prototype,
      'getBoundingClientRect',
    ).mockReturnValue(rect);
    const overlay = document.querySelector('svg.map-overlay')!;
    const body = screen.getByLabelText('Surface 1: drag to move it');
    expect(body).not.toHaveClass('selected');
    fireEvent.pointerDown(body, { button: 0, clientX: 400, clientY: 225 });
    expect(
      within(inspector()).getByRole('heading', {
        name: 'Surface 1 · Output 1',
      }),
    ).toBeVisible();
    expect(body).toHaveClass('selected');
    fireEvent.pointerMove(overlay, { clientX: 480, clientY: 225 });
    fireEvent.pointerUp(overlay);
    expect(corners()[0][0]).toBeCloseTo(0.1, 9);
    expect(corners()[0][1]).toBe(0);
  });

  it('ignores a right-button press', async () => {
    const { inspector, tree } = await setup();
    fireEvent.click(
      within(tree()).getByRole('button', { name: 'Add a surface to Output 1' }),
    );
    fireEvent.pointerDown(screen.getByLabelText('Surface 1: drag to move it'), {
      button: 2,
    });
    expect(
      within(inspector()).getByRole('heading', {
        name: 'Surface 2 · Output 1',
      }),
    ).toBeVisible();
  });
});

describe('the side column borders', () => {
  beforeEach(viewMeasuredInA1920Window);
  const border = (name: 'Outputs width' | 'Inspector width') =>
    screen.getByRole('separator', { name });
  const shownWidth = (name: string) =>
    screen.getByRole('main').style.getPropertyValue(name);

  it('show a border after Outputs and after the panel, at 280 and 480 px', async () => {
    await setup();
    expect(border('Outputs width')).toHaveAttribute('aria-valuenow', '280');
    expect(border('Inspector width')).toHaveAttribute('aria-valuenow', '480');
    expect(shownWidth('--map-outputs-width')).toBe('280px');
    expect(shownWidth('--map-inspector-width')).toBe('480px');
  });

  it('widen Outputs and the panel going right, live while dragged', async () => {
    await setup();
    fireEvent.keyDown(border('Outputs width'), { key: 'ArrowRight' });
    expect(shownWidth('--map-outputs-width')).toBe('296px');
    const inspector = border('Inspector width');
    fireEvent.pointerDown(inspector, { button: 0, clientX: 700 });
    fireEvent.pointerMove(inspector, { clientX: 800 });
    expect(shownWidth('--map-inspector-width')).toBe('580px');
    expect(inspector).toHaveAttribute('aria-valuenow', '480');
    fireEvent.pointerUp(inspector, { clientX: 800 });
    expect(inspector).toHaveAttribute('aria-valuenow', '580');
    fireEvent.keyDown(inspector, { key: 'ArrowLeft' });
    expect(inspector).toHaveAttribute('aria-valuenow', '564');
    fireEvent.doubleClick(inspector);
    expect(shownWidth('--map-inspector-width')).toBe('480px');
  });
});

describe('the order of the columns', () => {
  it('reads Outputs, then the panel, then the canvas', async () => {
    await setup();
    const columns = [...screen.getByRole('main').children]
      .filter((child) => child.getAttribute('role') !== 'separator')
      .map((child) => child.getAttribute('aria-label') ?? child.className);
    expect(columns).toEqual(['Outputs', 'Map', 'map-canvas-panel module']);
  });
});

describe('masks on the output', () => {
  const rect = { left: 0, top: 0, width: 800, height: 450 } as DOMRect;
  const window: [number, number][] = [
    [0.1, 0.1],
    [0.5, 0.1],
    [0.5, 0.5],
  ];
  const masks = (store: ReturnType<typeof createProjectStore>) =>
    store.getState().project.projectionArrangement.outputMasks;
  const frame = () => document.querySelector<HTMLElement>('.map-frame')!;
  const click = (x: number, y: number) => {
    fireEvent.pointerDown(document.querySelector('.map-draw-area')!, {
      button: 0,
      clientX: x,
      clientY: y,
    });
  };
  const sized = () => {
    vi.spyOn(
      HTMLCanvasElement.prototype,
      'getBoundingClientRect',
    ).mockReturnValue(rect);
  };
  const masked = async () => {
    const kit = await setup();
    act(() => {
      kit.store.commit(
        addMask(
          kit.output as never,
          '00000000-0000-4000-8000-0000000000e1' as never,
          window,
        ),
      );
    });
    kit.select('Mask 1, mask');
    return kit;
  };

  it('draws a mask: clicks add points, the first point closes it', async () => {
    const { tree, store, inspector, edits } = await setup();
    sized();
    fireEvent.click(
      within(tree()).getByRole('button', { name: 'Draw a mask on Output 1' }),
    );
    expect(hints()).toEqual([
      'Click: add a point',
      'Enter: close the shape',
      'Backspace: remove the last point',
      'Escape: stop',
    ]);
    expect(document.activeElement).toBe(frame());
    click(80, 45);
    click(400, 45);
    click(400, 225);
    fireEvent.keyDown(frame(), { key: 'Backspace' });
    expect(
      screen.queryByRole('button', { name: 'New mask, point 3' }),
    ).not.toBeInTheDocument();
    click(400, 225);
    expect(masks(store)).toEqual([]);
    fireEvent.pointerDown(
      screen.getByRole('button', { name: 'New mask, point 1' }),
      { button: 0 },
    );
    expect(masks(store)[0]?.points).toEqual(window);
    expect(edits()).toEqual(['outputMask.add']);
    expect(
      within(tree()).getByRole('button', { name: 'Mask 1, mask' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(
      within(inspector()).getByRole('heading', { name: 'Mask 1 · Output 1' }),
    ).toBeVisible();
    expect(hints()).toEqual([
      'Shift+drag: lock the direction',
      'Arrows: 1 px',
      'Shift+arrows: 10 px',
      'Double-click an edge: add a point',
      'Delete: remove the point',
    ]);
    expect(
      screen.getAllByRole('button', { name: /^Mask 1, point \d/ }),
    ).toHaveLength(3);
  });

  it('closes with Enter from 3 points, and Escape draws nothing', async () => {
    const { tree, store } = await setup();
    sized();
    const draw = () => {
      fireEvent.click(
        within(tree()).getByRole('button', { name: 'Draw a mask on Output 1' }),
      );
    };
    draw();
    click(80, 45);
    click(400, 45);
    fireEvent.keyDown(frame(), { key: 'Enter' });
    expect(masks(store)).toEqual([]);
    fireEvent.keyDown(frame(), { key: 'Escape' });
    expect(document.querySelector('.map-draw-area')).toBeNull();
    draw();
    click(80, 45);
    click(400, 45);
    click(400, 225);
    fireEvent.keyDown(frame(), { key: 'Enter' });
    expect(masks(store)).toHaveLength(1);
  });

  it('sets Feather and Invert, and deletes in two clicks', async () => {
    const { store, inspector, type, edits } = await masked();
    type('Feather (px)', '24');
    fireEvent.click(
      within(inspector()).getByRole('checkbox', { name: 'Invert' }),
    );
    expect(masks(store)[0]).toMatchObject({ featherPx: 24, invert: true });
    const remove = within(inspector()).getByRole('button', {
      name: 'Delete mask',
    });
    fireEvent.click(remove);
    expect(masks(store)).toHaveLength(1);
    fireEvent.click(remove);
    expect(masks(store)).toEqual([]);
    expect(edits()).toEqual([
      'outputMask.add',
      'outputMask.feather',
      'outputMask.invert',
      'outputMask.delete',
    ]);
  });

  it('adds a point by a double-click on an edge; Delete removes it', async () => {
    const { store } = await masked();
    sized();
    const outline = document.querySelector('polygon.map-mask')!;
    fireEvent.doubleClick(outline, { clientX: 700, clientY: 400 });
    expect(masks(store)[0]?.points).toHaveLength(3);
    fireEvent.doubleClick(outline, { clientX: 240, clientY: 47 });
    const [x, y] = masks(store)[0]?.points[1] ?? [0, 0];
    expect(x).toBeCloseTo(0.3, 9);
    expect(y).toBeCloseTo(0.1, 9);
    fireEvent.keyDown(
      screen.getByRole('button', { name: /^Mask 1, point 2,/ }),
      { key: 'Delete' },
    );
    expect(masks(store)[0]?.points).toEqual(window);
    fireEvent.keyDown(
      screen.getByRole('button', { name: /^Mask 1, point 2,/ }),
      { key: 'Delete' },
    );
    expect(masks(store)[0]?.points).toHaveLength(3);
  });

  it('removes a point with Backspace too', async () => {
    const { store } = await masked();
    sized();
    fireEvent.doubleClick(document.querySelector('polygon.map-mask')!, {
      clientX: 240,
      clientY: 47,
    });
    expect(masks(store)[0]?.points).toHaveLength(4);
    expect(
      fireEvent.keyDown(
        screen.getByRole('button', { name: /^Mask 1, point 2,/ }),
        { key: 'Backspace' },
      ),
    ).toBe(false);
    expect(masks(store)[0]?.points).toEqual(window);
  });

  it('keeps drawing on a press around the output', async () => {
    const { tree } = await setup();
    sized();
    fireEvent.click(
      within(tree()).getByRole('button', { name: 'Draw a mask on Output 1' }),
    );
    click(80, 45);
    fireEvent.pointerDown(document.querySelector('.map-stage')!, { button: 0 });
    expect(
      screen.getByRole('button', { name: 'New mask, point 1' }),
    ).toBeInTheDocument();
  });

  it('leaves the mask alone while a field has the keys', async () => {
    const { store, type, inspector } = await masked();
    const name = within(inspector()).getByRole('textbox', { name: 'Name' });
    fireEvent.keyDown(name, { key: 'Backspace' });
    fireEvent.keyDown(name, { key: 'Delete' });
    fireEvent.keyDown(name, { key: 'Enter' });
    type('Name', 'Door');
    expect(masks(store)[0]).toMatchObject({ name: 'Door', points: window });
  });
});

describe('a surface’s Shape', () => {
  it('turns to Free shape as the four corners, with square points, and back', async () => {
    const { store, inspector, edits } = await setup();
    const surface = () =>
      store.getState().project.projectionArrangement.mappingSurfaces[0]!;
    fireEvent.click(
      within(inspector()).getByRole('button', { name: 'Free shape' }),
    );
    expect(surface().shape).toEqual([
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]);
    expect(
      screen.getAllByRole('button', { name: /^Surface 1, shape point/ }),
    ).toHaveLength(4);
    const corner = screen.getByRole('button', {
      name: /Surface 1, Top-left corner/,
    });
    const point = screen.getByRole('button', {
      name: /^Surface 1, shape point 1,/,
    });
    expect(
      corner.compareDocumentPosition(point) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(hints()).toHaveLength(5);
    fireEvent.keyDown(
      screen.getByRole('button', { name: /^Surface 1, shape point 2,/ }),
      { key: 'Delete' },
    );
    expect(surface().shape).toHaveLength(3);
    fireEvent.click(
      within(inspector()).getByRole('button', { name: 'Rectangle' }),
    );
    expect(surface()).not.toHaveProperty('shape');
    expect(edits()).toEqual([
      'surface.shape',
      'surface.shape',
      'surface.shape',
    ]);
  });
});

describe('moving mask and shape points on the canvas', () => {
  const rect = { left: 0, top: 0, width: 800, height: 450 } as DOMRect;
  const window: [number, number][] = [
    [0.1, 0.1],
    [0.5, 0.1],
    [0.5, 0.5],
  ];
  const overlay = () => document.querySelector('svg.map-overlay')!;
  const sized = () => {
    vi.spyOn(
      HTMLCanvasElement.prototype,
      'getBoundingClientRect',
    ).mockReturnValue(rect);
  };

  it('selects a mask by its outline, drags it whole, then one point', async () => {
    const { store, inspector, edits } = await setup();
    sized();
    act(() => {
      store.commit(
        addMask(
          store.getState().project.projectionArrangement.outputDestinations[0]!
            .id,
          '00000000-0000-4000-8000-0000000000e1' as never,
          window,
        ),
      );
    });
    const points = () =>
      store.getState().project.projectionArrangement.outputMasks[0]!.points;
    fireEvent.pointerDown(document.querySelector('polygon.map-mask')!, {
      button: 0,
      clientX: 240,
      clientY: 90,
    });
    expect(
      within(inspector()).getByRole('heading', { name: 'Mask 1 · Output 1' }),
    ).toBeVisible();
    fireEvent.pointerMove(overlay(), { clientX: 320, clientY: 90 });
    fireEvent.pointerUp(overlay());
    expect(points()[0]?.[0]).toBeCloseTo(0.2, 9);
    expect(points()[2]?.[0]).toBeCloseTo(0.6, 9);
    fireEvent.pointerDown(
      screen.getByRole('button', { name: /^Mask 1, point 3,/ }),
      { button: 0, clientX: 480, clientY: 225 },
    );
    fireEvent.pointerMove(overlay(), { clientX: 560, clientY: 315 });
    fireEvent.pointerUp(overlay());
    expect(points()[2]).toEqual([0.7, 0.7]);
    expect(edits()).toEqual([
      'outputMask.add',
      'outputMask.points',
      'outputMask.points',
    ]);
  });

  it('nudges a mask point by keys, as one edit when it loses the focus', async () => {
    const { store, select, edits } = await setup();
    act(() => {
      store.commit(
        addMask(
          store.getState().project.projectionArrangement.outputDestinations[0]!
            .id,
          '00000000-0000-4000-8000-0000000000e1' as never,
          window,
        ),
      );
    });
    select('Mask 1, mask');
    const point = screen.getByRole('button', { name: /^Mask 1, point 1,/ });
    fireEvent.keyDown(point, { key: 'ArrowRight' });
    fireEvent.keyDown(point, { key: 'ArrowDown', shiftKey: true });
    fireEvent.keyDown(point, { key: 'KeyA' });
    fireEvent.blur(point);
    const [x, y] =
      store.getState().project.projectionArrangement.outputMasks[0]!.points[0]!;
    expect(x).toBeCloseTo(0.101, 9);
    expect(y).toBeCloseTo(0.11, 9);
    expect(edits()).toEqual(['outputMask.add', 'outputMask.points']);
  });

  it('adds a shape point on an edge and nudges it, through the corners', async () => {
    const { store, inspector, edits } = await setup();
    sized();
    const shape = () =>
      store.getState().project.projectionArrangement.mappingSurfaces[0]!.shape;
    fireEvent.click(
      within(inspector()).getByRole('button', { name: 'Free shape' }),
    );
    const outline = document.querySelector('polygon.map-shape')!;
    fireEvent.doubleClick(outline, { clientX: 700, clientY: 225 });
    expect(shape()).toHaveLength(4);
    fireEvent.doubleClick(outline, { clientX: 400, clientY: 2 });
    expect(shape()?.[1]?.[0]).toBeCloseTo(0.5, 9);
    expect(shape()?.[1]?.[1]).toBeCloseTo(0, 9);
    const point = screen.getByRole('button', {
      name: /^Surface 1, shape point 2,/,
    });
    fireEvent.keyDown(point, { key: 'ArrowDown', shiftKey: true });
    fireEvent.blur(point);
    expect(shape()?.[1]?.[1]).toBeCloseTo(0.01, 9);
    expect(edits()).toEqual([
      'surface.shape',
      'surface.shape',
      'surface.shape',
    ]);
  });
});

describe('where the canvas draws masks, shapes and points', () => {
  const window: [number, number][] = [
    [0.1, 0.1],
    [0.5, 0.1],
    [0.5, 0.5],
  ];
  const overlay = () => document.querySelector('svg.map-overlay')!;
  const frame = () => document.querySelector<HTMLElement>('.map-frame')!;
  const masks = (store: ReturnType<typeof createProjectStore>) =>
    store.getState().project.projectionArrangement.outputMasks;
  const offset = () => {
    vi.spyOn(
      HTMLCanvasElement.prototype,
      'getBoundingClientRect',
    ).mockReturnValue({
      left: 100,
      top: 50,
      width: 800,
      height: 450,
    } as DOMRect);
  };
  const square = (element: Element, x: number, y: number) => {
    expect(element).toHaveAttribute('x', String(x - 5));
    expect(element).toHaveAttribute('y', String(y - 5));
    expect(element).toHaveAttribute('width', '10');
    expect(element).toHaveAttribute('height', '10');
  };

  it('draws a mask where it is, its points once selected, and a drag live', async () => {
    const { store, output, select } = await setup();
    offset();
    act(() => {
      store.commit(
        addMask(
          output as never,
          '00000000-0000-4000-8000-0000000000e1' as never,
          window,
        ),
      );
    });
    const outline = () => document.querySelector('polygon.map-mask')!;
    expect(outline()).toHaveAttribute('points', '80,45 400,45 400,225');
    expect(
      screen.queryByRole('button', { name: /^Mask 1, point/ }),
    ).not.toBeInTheDocument();
    select('Mask 1, mask');
    square(
      screen.getByRole('button', { name: 'Mask 1, point 2, 50.0%, 10.0%' }),
      400,
      45,
    );
    fireEvent.pointerDown(
      screen.getByRole('button', { name: /^Mask 1, point 3,/ }),
      { button: 0, clientX: 500, clientY: 275 },
    );
    fireEvent.pointerMove(overlay(), { clientX: 580, clientY: 365 });
    expect(outline()).toHaveAttribute('points', '80,45 400,45 480,315');
    fireEvent.pointerUp(overlay());
    expect(masks(store)[0]?.points[2]).toEqual([0.6, 0.7]);
  });

  it('draws every point after every outline, so a point takes the press', async () => {
    const { store, output, select, tree } = await setup();
    for (const id of ['e1', 'e2']) {
      act(() => {
        store.commit(
          addMask(
            output as never,
            `00000000-0000-4000-8000-0000000000${id}` as never,
            window,
          ),
        );
      });
    }
    fireEvent.click(
      within(tree()).getByRole('button', { name: 'Add a surface to Output 1' }),
    );
    const outlines = () => [
      ...document.querySelectorAll('polygon.map-surface, polygon.map-mask'),
    ];
    const follows = (point: Element) => {
      expect(outlines()).toHaveLength(4);
      for (const outline of outlines()) {
        expect(
          outline.compareDocumentPosition(point) &
            Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
      }
    };
    select('Surface 1 · Scene 1');
    follows(
      screen.getByRole('button', { name: /^Surface 1, top-left corner/i }),
    );
    select('Mask 1, mask');
    follows(screen.getByRole('button', { name: /^Mask 1, point 1,/ }));
  });

  it('draws a mask being drawn over every outline and every point', async () => {
    const { store, output, runtime, client, arrangement } = await setup();
    act(() => {
      store.commit(
        addMask(
          output as never,
          '00000000-0000-4000-8000-0000000000e1' as never,
          window,
        ),
      );
    });
    const surface = arrangement().mappingSurfaces[0]!;
    const mask = arrangement().outputMasks[0]!;
    cleanup();
    const none = () => undefined;
    render(
      <MapCanvas
        outputId={output}
        outputName="Output 1"
        surfaces={[surface]}
        resolution={undefined}
        shape={{ width: 1920, height: 1080 }}
        selected={surface.id}
        masks={[mask]}
        selectedMask={mask.id}
        drawing={[[0.2, 0.2]]}
        onDraw={{ add: none, close: none, back: none, stop: none }}
        store={store}
        runtime={runtime}
        client={client.client}
        onSelect={none}
        onPoint={none}
        editable
      />,
    );
    const drawing = document.querySelector('g.map-drawing')!;
    const under = [
      ...overlay().querySelectorAll('polygon, [role="button"]'),
    ].filter((element) => !drawing.contains(element));
    expect(under.map((element) => element.tagName)).toEqual([
      'polygon',
      'polygon',
      ...Array<string>(4).fill('circle'),
      ...Array<string>(3).fill('rect'),
    ]);
    for (const element of under) {
      expect(
        element.compareDocumentPosition(drawing) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
  });

  it('draws a mask being drawn: its points, its lines, and where it goes next', async () => {
    const { store, tree } = await setup();
    offset();
    fireEvent.click(
      within(tree()).getByRole('button', { name: 'Draw a mask on Output 1' }),
    );
    const area = () => document.querySelector('.map-draw-area')!;
    const click = (x: number, y: number) => {
      fireEvent.pointerDown(area(), { button: 0, clientX: x, clientY: y });
    };
    click(180, 95);
    expect(document.querySelector('.map-draft')).toBeNull();
    expect(document.querySelector('.map-rubber')).toBeNull();
    fireEvent.pointerMove(area(), { clientX: 500, clientY: 95 });
    expect(document.querySelector('.map-rubber')).toHaveAttribute(
      'points',
      '80,45 400,45',
    );
    click(500, 95);
    click(500, 275);
    expect(document.querySelector('.map-draft')).toHaveAttribute(
      'points',
      '80,45 400,45 400,225',
    );
    const point = (index: number) =>
      screen.getByRole('button', { name: `New mask, point ${String(index)}` });
    expect(point(1)).toHaveClass('map-draw-first');
    expect(point(2)).toHaveClass('map-mask-point');
    square(point(1), 80, 45);
    square(point(3), 400, 225);
    fireEvent.pointerDown(point(2), { button: 0 });
    expect(masks(store)).toEqual([]);
    expect(fireEvent.keyDown(frame(), { key: 'a' })).toBe(true);
    expect(fireEvent.keyDown(frame(), { key: 'Enter' })).toBe(false);
    expect(masks(store)[0]?.points).toEqual(window);
  });

  it('takes 32 points at most', async () => {
    const { store, tree } = await setup();
    offset();
    fireEvent.click(
      within(tree()).getByRole('button', { name: 'Draw a mask on Output 1' }),
    );
    for (let index = 0; index < 33; index += 1) {
      fireEvent.pointerDown(document.querySelector('.map-draw-area')!, {
        button: 0,
        clientX: 110 + index * 20,
        clientY: 60 + (index % 2) * 300,
      });
    }
    fireEvent.keyDown(frame(), { key: 'Enter' });
    expect(masks(store)[0]?.points).toHaveLength(32);
  });

  it('marks a free shape’s outline, says it is valid, and places mesh points', async () => {
    const { inspector, type } = await setup();
    fireEvent.click(
      within(inspector()).getByRole('button', { name: 'Free shape' }),
    );
    expect(document.querySelector('polygon.map-surface')).toHaveClass('shaped');
    expect(within(inspector()).getByText('The shape is valid.')).toBeVisible();
    square(
      screen.getByRole('button', { name: /^Surface 1, shape point 2,/ }),
      800,
      0,
    );
    fireEvent.click(
      within(inspector()).getByRole('button', { name: 'Rectangle' }),
    );
    type('Columns', '2');
    const point = screen.getByRole('button', {
      name: /^Surface 1, point 2, 2,/,
    });
    expect(point).toHaveAttribute('cx', '400');
    expect(point).toHaveAttribute('cy', '450');
  });
});

describe('edge blend', () => {
  const blend = (store: ReturnType<typeof createProjectStore>) =>
    store.getState().project.projectionArrangement.outputDestinations[0]!.blend;
  const slider = (inspector: HTMLElement, name: string, edge?: string) =>
    within(
      edge
        ? within(inspector).getByRole('group', {
            name: `Blend of the ${edge} edge`,
          })
        : inspector,
    ).getByRole('slider', { name });
  const rect = { left: 0, top: 0, width: 800, height: 450 } as DOMRect;

  it('shows No blend and a button per edge, and an edge starts at 200 px', async () => {
    const { inspector, showOutput, store, edits } = await setup();
    showOutput();
    expect(
      within(inspector()).getByRole('heading', { name: 'Edge blend' }),
    ).toBeVisible();
    expect(within(inspector()).getByText('No blend')).toBeVisible();
    expect(
      within(inspector()).queryByRole('slider', { name: 'Gamma' }),
    ).toBeNull();
    fireEvent.click(
      within(inspector()).getByRole('button', { name: 'Blend the right edge' }),
    );
    expect(blend(store)?.right.widthPx).toBe(200);
    expect(
      within(inspector()).getByRole('heading', { name: 'Right' }),
    ).toBeVisible();
    expect(slider(inspector(), 'Width (px)', 'right')).toHaveValue('200');
    expect(slider(inspector(), 'Power', 'right')).toHaveValue('2');
    expect(slider(inspector(), 'Gamma')).toHaveValue('2.2');
    expect(within(inspector()).getByText('Off')).toBeVisible();
    expect(
      within(inspector()).queryByRole('button', {
        name: 'Blend the right edge',
      }),
    ).toBeNull();
    expect(edits()).toEqual(['output.blend']);
  });

  it('sets Width, Power and Gamma, a drag one Undo step, and removes an edge', async () => {
    const { inspector, showOutput, store, edits } = await setup();
    showOutput();
    fireEvent.click(
      within(inspector()).getByRole('button', { name: 'Blend the left edge' }),
    );
    const width = slider(inspector(), 'Width (px)', 'left');
    fireEvent.change(width, { target: { value: '300' } });
    fireEvent.change(width, { target: { value: '340' } });
    fireEvent.pointerUp(width);
    expect(blend(store)?.left.widthPx).toBe(340);
    expect(edits()).toEqual(['output.blend', 'output.blend']);
    const power = slider(inspector(), 'Power', 'left');
    fireEvent.change(power, { target: { value: '3' } });
    fireEvent.pointerUp(power);
    expect(blend(store)?.left.power).toBe(3);
    const gamma = slider(inspector(), 'Gamma');
    fireEvent.change(gamma, { target: { value: '1.8' } });
    fireEvent.pointerUp(gamma);
    expect(blend(store)?.gamma).toBe(1.8);
    fireEvent.click(
      within(inspector()).getByRole('button', {
        name: 'Remove the left edge blend',
      }),
    );
    expect(blend(store)?.left.widthPx).toBe(0);
    expect(
      within(inspector()).queryByRole('slider', { name: 'Gamma' }),
    ).toBeNull();
    expect(within(inspector()).getByText('No blend')).toBeVisible();
  });

  it('draws a grip at each edge’s inner edge and drags its Width, one Undo step', async () => {
    const { inspector, showOutput, store, edits } = await setup();
    vi.spyOn(
      HTMLCanvasElement.prototype,
      'getBoundingClientRect',
    ).mockReturnValue(rect);
    showOutput();
    fireEvent.click(
      within(inspector()).getByRole('button', { name: 'Blend the right edge' }),
    );
    const grip = screen.getByRole('slider', { name: 'Right edge blend width' });
    expect(grip).toHaveAttribute('aria-valuenow', '200');
    fireEvent.pointerDown(grip, { button: 0, clientX: 700, clientY: 225 });
    fireEvent.pointerMove(grip, { clientX: 640, clientY: 225 });
    fireEvent.pointerMove(grip, { clientX: 560, clientY: 225 });
    fireEvent.pointerUp(grip);
    expect(blend(store)?.right.widthPx).toBe(576);
    expect(edits()).toEqual(['output.blend', 'output.blend']);
    fireEvent.pointerMove(grip, { clientX: 100, clientY: 225 });
    expect(blend(store)?.right.widthPx).toBe(576);
  });

  it('measures a vertical edge on the render height, and nudges by keys', async () => {
    const { inspector, showOutput, store } = await setup();
    vi.spyOn(
      HTMLCanvasElement.prototype,
      'getBoundingClientRect',
    ).mockReturnValue(rect);
    showOutput();
    fireEvent.click(
      within(inspector()).getByRole('button', { name: 'Blend the top edge' }),
    );
    const grip = screen.getByRole('slider', { name: 'Top edge blend width' });
    fireEvent.pointerDown(grip, { button: 0, clientX: 400, clientY: 50 });
    fireEvent.pointerMove(grip, { clientX: 400, clientY: 90 });
    fireEvent.pointerUp(grip);
    expect(blend(store)?.top.widthPx).toBe(216);
    fireEvent.keyDown(grip, { key: 'ArrowDown' });
    expect(blend(store)?.top.widthPx).toBe(217);
    fireEvent.keyDown(grip, { key: 'ArrowUp', shiftKey: true });
    expect(blend(store)?.top.widthPx).toBe(207);
    fireEvent.keyDown(grip, { key: 'ArrowLeft' });
    expect(blend(store)?.top.widthPx).toBe(207);
  });

  it('widens a right edge toward the left, and never goes under 1 px', async () => {
    const { inspector, showOutput, store } = await setup();
    showOutput();
    fireEvent.click(
      within(inspector()).getByRole('button', { name: 'Blend the right edge' }),
    );
    const grip = screen.getByRole('slider', { name: 'Right edge blend width' });
    expect(grip).toHaveAttribute('aria-valuemin', '1');
    expect(grip).toHaveAttribute('aria-valuemax', '1000');
    expect(grip).toHaveAttribute('rx', '4');
    expect(grip).toHaveAttribute('tabindex', '0');
    expect(
      screen.queryByRole('slider', { name: 'Left edge blend width' }),
    ).toBeNull();
    expect(slider(inspector(), 'Width (px)', 'right')).toHaveAttribute(
      'min',
      '1',
    );
    fireEvent.keyDown(grip, { key: 'ArrowLeft' });
    expect(blend(store)?.right.widthPx).toBe(201);
    fireEvent.keyDown(grip, { key: 'ArrowRight', shiftKey: true });
    expect(blend(store)?.right.widthPx).toBe(191);
    for (let step = 0; step < 20; step += 1) {
      fireEvent.keyDown(grip, { key: 'ArrowRight', shiftKey: true });
    }
    expect(blend(store)?.right.widthPx).toBe(1);
    expect(
      screen.getByRole('slider', { name: 'Right edge blend width' }),
    ).toBeVisible();
    expect(slider(inspector(), 'Width (px)', 'right')).toHaveValue('1');
  });

  it('keeps the Off line only while an edge is off, and the buttons that remain', async () => {
    const { inspector, showOutput } = await setup();
    showOutput();
    const add = (edge: string) =>
      fireEvent.click(
        within(inspector()).getByRole('button', {
          name: `Blend the ${edge} edge`,
        }),
      );
    add('left');
    add('right');
    add('top');
    expect(
      within(inspector()).getByRole('button', {
        name: 'Blend the bottom edge',
      }),
    ).toBeVisible();
    expect(within(inspector()).getByText('Off')).toBeVisible();
    add('bottom');
    expect(within(inspector()).queryByText('Off')).toBeNull();
    expect(within(inspector()).queryByText('No blend')).toBeNull();
  });

  it('ignores a press of another button and moves nothing after the release', async () => {
    const { inspector, showOutput, store } = await setup();
    vi.spyOn(
      HTMLCanvasElement.prototype,
      'getBoundingClientRect',
    ).mockReturnValue(rect);
    showOutput();
    fireEvent.click(
      within(inspector()).getByRole('button', { name: 'Blend the left edge' }),
    );
    const grip = screen.getByRole('slider', { name: 'Left edge blend width' });
    fireEvent.pointerDown(grip, { button: 2, clientX: 80, clientY: 225 });
    fireEvent.pointerMove(grip, { clientX: 300, clientY: 225 });
    expect(blend(store)?.left.widthPx).toBe(200);
    fireEvent.pointerDown(grip, { button: 0, clientX: 80, clientY: 225 });
    fireEvent.pointerCancel(grip);
    fireEvent.pointerMove(grip, { clientX: 300, clientY: 225 });
    expect(blend(store)?.left.widthPx).toBe(200);
  });
});

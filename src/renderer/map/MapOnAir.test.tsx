import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createProjectStore } from '../../domain/project-store';
import type { ProjectStore } from '../../domain/project-store';
import {
  activityOf,
  type ProjectionRuntime,
} from '../output/projection-runtime';
import type { Display } from '../../domain/bridge';
import { fakeProjection, laptop, projector } from '../output/test-projection';
import { createRunRuntime, type RunRuntime } from '../run/run-runtime';
import { fakeClient, groupAction, newProject } from '../test-kit';
import { MapGuardProvider } from './map-guard';
import { MapView } from './MapView';
import {
  addMask,
  duplicateOutput,
  setSurfaceShape,
} from '../../domain/map-edits';
import { useMapGuardValue } from './use-map-guard';
import type { RenderClient } from '../render-client';

class QuietObserver {
  observe() {
    return undefined;
  }
  disconnect() {
    return undefined;
  }
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', QuietObserver);
});

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

function GuardedMap(props: {
  store: ProjectStore;
  run: RunRuntime;
  projection: ProjectionRuntime;
  client: RenderClient;
  inMap?: boolean;
}) {
  const guard = useMapGuardValue({ ...props, inMap: props.inMap ?? true });
  return (
    <MapGuardProvider value={guard}>
      <MapView
        store={props.store}
        runtime={props.projection}
        client={props.client}
      />
    </MapGuardProvider>
  );
}

async function setup(displays: readonly Display[] = [projector]) {
  const store = createProjectStore(newProject());
  const client = fakeClient();
  const run = createRunRuntime({
    store,
    position: () => 0,
    frame: () => () => undefined,
  });
  const fake = fakeProjection(store, client.client, {
    displays: [...displays],
    show: run,
  });
  const output = store.getState().project.projectionArrangement
    .outputDestinations[0]!.id as string;
  await fake.runtime.assign(output, projector);
  fake.runtime.activate(output);
  const view = (inMap: boolean) => (
    <GuardedMap
      store={store}
      run={run}
      projection={fake.runtime}
      client={client.client}
      inMap={inMap}
    />
  );
  const { rerender } = render(view(true));
  await settle();
  act(() => {
    run.setOnAir(true);
  });
  const tree = () => screen.getByRole('navigation', { name: 'Outputs' });
  const inspector = () => screen.getByRole('complementary', { name: 'Map' });
  const select = (name: string | RegExp) => {
    fireEvent.click(within(tree()).getByRole('button', { name }));
  };
  const corners = () =>
    store.getState().project.projectionArrangement.mappingSurfaces[0]!.corners;
  const typeCorner = (value: string) => {
    const field = within(inspector()).getByRole('textbox', {
      name: 'Top-left X (px)',
    });
    fireEvent.change(field, { target: { value } });
    fireEvent.keyDown(field, { key: 'Enter' });
  };
  const enableLive = () => {
    fireEvent.click(
      screen.getByRole('button', { name: 'Enable live editing' }),
    );
    const dialog = screen.getByRole('dialog', {
      name: 'Enable live editing on Output 1',
    });
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Enable live editing' }),
    );
  };
  return {
    store,
    run,
    fake,
    output,
    leaveMap: () => {
      rerender(view(false));
    },
    tree,
    inspector,
    select,
    corners,
    typeCorner,
    enableLive,
  };
}

const SURFACE_NOTES = 4;
const OUTPUT_NOTES = 5;

describe('Map while On Air', () => {
  it('opens protected: inspection only, structural changes Off Air only', async () => {
    const {
      inspector,
      typeCorner,
      corners,
      tree,
      store,
      fake,
      output,
      select,
    } = await setup();
    expect(
      screen.getByText(
        'On Air: Map is protected. Enable live editing on an output to align it.',
      ),
    ).toBeInTheDocument();
    const before = corners();
    expect(
      within(inspector()).getByRole('textbox', { name: 'Top-left X (px)' }),
    ).toBeDisabled();
    typeCorner('100');
    expect(corners()).toEqual(before);
    expect(
      within(inspector()).getByRole('combobox', { name: 'Starts with' }),
    ).toBeDisabled();
    expect(within(inspector()).getAllByText('Off Air only.')).toHaveLength(
      SURFACE_NOTES,
    );
    expect(
      within(tree()).getByRole('button', { name: '+ Output' }),
    ).toBeDisabled();
    expect(
      within(tree()).getByRole('button', { name: 'Add a surface to Output 1' }),
    ).toBeDisabled();
    for (const [menu, actions] of [
      ['Actions for Surface 1', ['Duplicate surface', 'Delete surface']],
      ['Actions for Output 1', ['Duplicate output', 'Delete output']],
    ] as const) {
      if (menu === 'Actions for Output 1') select(/^Output 1 ·/);
      for (const action of actions) {
        const item = groupAction(inspector(), menu, action);
        expect(item).toHaveAttribute('aria-disabled', 'true');
        expect(item).toHaveAccessibleDescription('Off Air only.');
        fireEvent.click(item);
      }
    }
    expect(store.getState().undoStack).toEqual([]);
    expect(
      within(inspector()).getByRole('combobox', { name: 'Display' }),
    ).toBeDisabled();
    expect(within(inspector()).getAllByText('Off Air only.')).toHaveLength(
      OUTPUT_NOTES,
    );
    expect(
      within(inspector()).getByRole('slider', { name: 'Width (px)' }),
    ).toBeDisabled();
    expect(
      within(
        within(inspector()).getByRole('group', { name: 'Render size' }),
      ).getByRole('button'),
    ).toBeDisabled();
    const stop = screen.getByRole('button', {
      name: 'Projecting · click to stop',
    });
    expect(stop).toHaveAttribute('aria-disabled', 'true');
    expect(stop).toHaveAccessibleDescription(
      'Enable live editing on this output first.',
    );
    fireEvent.click(stop);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(activityOf(fake.runtime.getState(), output)).toBe('active');
  });

  it('aligns an output after Enable live editing, until Lock destination', async () => {
    const { inspector, typeCorner, corners, enableLive, tree } = await setup();
    const bar = screen.getByRole('group', { name: 'Output 1' });
    expect(within(bar).queryByText('LIVE EDIT')).toBeNull();
    enableLive();
    expect(within(bar).getByText('LIVE EDIT')).toBeVisible();
    expect(
      within(tree()).getByRole('button', {
        name: /^Output 1 · ● Projecting · .* · LIVE EDIT$/,
      }),
    ).toBeInTheDocument();
    typeCorner('192');
    expect(corners()[0][0]).toBeCloseTo(0.1);
    expect(within(inspector()).getAllByText('Off Air only.')).toHaveLength(
      SURFACE_NOTES - 1,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Lock destination' }));
    expect(
      within(inspector()).getByRole('textbox', { name: 'Top-left X (px)' }),
    ).toBeDisabled();
    expect(within(bar).queryByText('LIVE EDIT')).toBeNull();
  });

  it('keeps another output locked while one output is in LIVE EDIT', async () => {
    const { store, run, fake, output, tree, inspector, enableLive } =
      await setup([projector, laptop]);
    const copy = '00000000-0000-4000-8000-0000000000f2';
    act(() => {
      run.setOnAir(false);
      store.commit(
        duplicateOutput(output as never, copy as never, [
          '00000000-0000-4000-8000-0000000000f3' as never,
        ]),
      );
    });
    await act(() => fake.runtime.assign(copy, laptop));
    act(() => {
      fake.runtime.activate(copy);
      run.setOnAir(true);
    });
    enableLive();
    const fields = () => ({
      corner: within(inspector()).getByRole('textbox', {
        name: 'Top-left X (px)',
      }),
      startsWith: within(inspector()).getByRole('combobox', {
        name: 'Starts with',
      }),
      opacity: within(inspector()).getByRole('textbox', {
        name: 'Opacity (%)',
      }),
    });
    const corners = () =>
      screen.queryAllByRole('button', { name: / corner, / });
    fireEvent.click(
      within(tree()).getByRole('button', { name: /^Surface 1 copy/ }),
    );
    for (const field of Object.values(fields())) expect(field).toBeDisabled();
    expect(corners()).toHaveLength(0);
    fireEvent.click(
      within(tree()).getByRole('button', { name: /^Surface 1 · / }),
    );
    for (const field of Object.values(fields())) expect(field).toBeEnabled();
    expect(corners()).toHaveLength(4);
  });

  it('asks before stopping the projection of a live output', async () => {
    const { enableLive, fake, output } = await setup();
    enableLive();
    const stop = screen.getByRole('button', {
      name: 'Projecting · click to stop',
    });
    expect(stop).toHaveAttribute('aria-disabled', 'false');
    expect(stop).not.toHaveAttribute('aria-describedby');
    fireEvent.click(stop);
    expect(activityOf(fake.runtime.getState(), output)).toBe('active');
    const dialog = screen.getByRole('dialog', {
      name: 'Stop projection on Output 1',
    });
    expect(dialog).toHaveTextContent('Output 1 stops projecting On Air.');
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Stop projection' }),
    );
    expect(activityOf(fake.runtime.getState(), output)).toBe('inactive');
    expect(screen.queryByText('LIVE EDIT')).toBeNull();
  });

  it('starts an output again On Air with no live editing, once its window was closed', async () => {
    const { fake, output } = await setup();
    act(() => {
      fake.closeFromOutside(output);
    });
    expect(activityOf(fake.runtime.getState(), output)).toBe('closed');
    const start = screen.getByRole('button', { name: 'Start projecting' });
    expect(start).toHaveAttribute('aria-disabled', 'false');
    expect(start).not.toHaveAttribute('aria-describedby');
    fireEvent.click(start);
    expect(activityOf(fake.runtime.getState(), output)).toBe('active');
    expect(
      screen.getByRole('button', { name: 'Projecting · click to stop' }),
    ).toHaveAttribute('aria-disabled', 'true');
  });

  it('keeps the focus on the toolbar button the question replaced: Lock destination, then Start projecting', async () => {
    await setup();
    const focusAndPress = (button: HTMLElement) => {
      button.focus();
      fireEvent.click(button);
    };
    const inDialog = (dialog: string, button: string) =>
      within(screen.getByRole('dialog', { name: dialog })).getByRole('button', {
        name: button,
      });
    focusAndPress(screen.getByRole('button', { name: 'Enable live editing' }));
    focusAndPress(
      inDialog('Enable live editing on Output 1', 'Enable live editing'),
    );
    expect(
      screen.getByRole('button', { name: 'Lock destination' }),
    ).toHaveFocus();
    focusAndPress(
      screen.getByRole('button', { name: 'Projecting · click to stop' }),
    );
    focusAndPress(inDialog('Stop projection on Output 1', 'Stop projection'));
    expect(
      screen.getByRole('button', { name: 'Start projecting' }),
    ).toHaveFocus();
  });

  it('asks before changing what a live surface starts with', async () => {
    const { enableLive, inspector, store } = await setup();
    enableLive();
    fireEvent.click(
      within(inspector()).getByRole('combobox', { name: 'Starts with' }),
    );
    fireEvent.click(
      within(screen.getByRole('listbox')).getByRole('option', { name: 'None' }),
    );
    const surface = () =>
      store.getState().project.projectionArrangement.mappingSurfaces[0]!;
    expect(surface().scene).not.toBeNull();
    const dialog = screen.getByRole('dialog', {
      name: 'Change what Output 1 shows',
    });
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Change scene' }),
    );
    expect(surface().scene).toBeNull();
  });

  it('asks before showing a test pattern; turning it off is immediate', async () => {
    const { fake, output } = await setup();
    const pattern = screen.getByRole('group', { name: 'Test pattern' });
    fireEvent.click(within(pattern).getByRole('button', { name: 'Grid' }));
    expect(fake.runtime.getState().patterns.get(output)).toBeUndefined();
    const dialog = screen.getByRole('dialog', {
      name: 'Show a test pattern on Output 1',
    });
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Show test pattern' }),
    );
    expect(fake.runtime.getState().patterns.get(output)).toBe('grid');
    fireEvent.click(within(pattern).getByRole('button', { name: 'Off' }));
    expect(fake.runtime.getState().patterns.get(output)).toBeUndefined();
  });

  it('reviews live changes and reverts a session as one new edit', async () => {
    const { store, typeCorner, corners, enableLive } = await setup();
    const start = corners();
    enableLive();
    typeCorner('192');
    const bar = screen.getByRole('group', { name: 'Output 1' });
    fireEvent.click(
      within(bar).getByRole('button', { name: 'Review live changes' }),
    );
    const dialog = screen.getByRole('dialog', {
      name: 'Live changes this session',
    });
    expect(dialog).toHaveTextContent('Output 1 · session 1 · LIVE EDIT on');
    expect(dialog).toHaveTextContent('Move corners · Surface 1');
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: 'Revert all session changes',
      }),
    );
    const confirm = screen.getByRole('dialog', {
      name: 'Revert Output 1 to the start of session 1',
    });
    fireEvent.click(
      within(confirm).getByRole('button', {
        name: 'Revert all session changes',
      }),
    );
    expect(corners()).toEqual(start);
    expect(store.getState().undoStack.at(-1)?.label).toBe('live.revert');
  });

  it('blocks an edge blend until LIVE EDIT, then lists the change for review', async () => {
    const { enableLive, inspector, select, store } = await setup();
    select(/^Output 1 ·/);
    const add = () =>
      within(inspector()).getByRole('button', { name: 'Blend the left edge' });
    expect(add().closest('fieldset')).toBeDisabled();
    enableLive();
    select(/^Output 1 ·/);
    fireEvent.click(add());
    const blend = () =>
      store.getState().project.projectionArrangement.outputDestinations[0]!
        .blend;
    expect(blend()?.left.widthPx).toBe(200);
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Output 1' })).getByRole(
        'button',
        { name: 'Review live changes' },
      ),
    );
    const dialog = screen.getByRole('dialog', {
      name: 'Live changes this session',
    });
    expect(dialog).toHaveTextContent('Change edge blend · Output 1');
  });

  it('enables nothing when the question is canceled, or closed with Escape', async () => {
    await setup();
    const bar = screen.getByRole('group', { name: 'Output 1' });
    const ask = () => {
      fireEvent.click(
        screen.getByRole('button', { name: 'Enable live editing' }),
      );
      return screen.getByRole('dialog', {
        name: 'Enable live editing on Output 1',
      });
    };
    fireEvent.click(within(ask()).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.keyDown(ask(), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(within(bar).queryByText('LIVE EDIT')).toBeNull();
  });

  it('closes the review of live changes with Close, or with Escape', async () => {
    const { enableLive } = await setup();
    enableLive();
    const bar = screen.getByRole('group', { name: 'Output 1' });
    const review = () => {
      fireEvent.click(
        within(bar).getByRole('button', { name: 'Review live changes' }),
      );
      return screen.getByRole('dialog', { name: 'Live changes this session' });
    };
    fireEvent.click(
      within(review()).getAllByRole('button', { name: 'Close' }).at(-1)!,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.keyDown(review(), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('reviews an opacity slider drag as one live change, and reverts it', async () => {
    const { store, enableLive, inspector } = await setup();
    const opacity = () =>
      store.getState().project.projectionArrangement.mappingSurfaces[0]!
        .opacity;
    enableLive();
    const slider = within(inspector()).getByRole('slider', {
      name: 'Opacity (%)',
    });
    fireEvent.change(slider, { target: { value: '70' } });
    fireEvent.change(slider, { target: { value: '40' } });
    fireEvent.pointerUp(slider);
    expect(opacity()).toBe(0.4);
    fireEvent.click(
      screen.getByRole('button', { name: 'Review live changes' }),
    );
    const dialog = screen.getByRole('dialog', {
      name: 'Live changes this session',
    });
    const changes = within(dialog)
      .getAllByRole('listitem')
      .map((item) => item.textContent)
      .filter((line) => line.startsWith('Change surface opacity'));
    expect(changes).toEqual(['Change surface opacity · Surface 1']);
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: 'Revert all session changes',
      }),
    );
    fireEvent.click(
      within(
        screen.getByRole('dialog', {
          name: 'Revert Output 1 to the start of session 1',
        }),
      ).getByRole('button', { name: 'Revert all session changes' }),
    );
    expect(opacity()).toBe(1);
  });

  it('ends LIVE EDIT when the user leaves Map', async () => {
    const { run, enableLive, leaveMap } = await setup();
    enableLive();
    expect(run.getState().liveEdit).toHaveLength(1);
    leaveMap();
    expect(run.getState().liveEdit).toEqual([]);
  });

  it('ends LIVE EDIT when On Air ends', async () => {
    const { run, enableLive, inspector, select } = await setup();
    enableLive();
    act(() => {
      run.setOnAir(false);
    });
    expect(run.getState().liveEdit).toEqual([]);
    expect(
      screen.queryByText(
        'On Air: Map is protected. Enable live editing on an output to align it.',
      ),
    ).toBeNull();
    expect(within(inspector()).queryByText('Off Air only.')).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Enable live editing' }),
    ).toBeNull();
    select(/^Output 1 ·/);
    expect(
      within(inspector()).getByRole('slider', { name: 'Width (px)' }),
    ).toBeEnabled();
  });

  it('shows no point to drag until live editing, and a mask’s Name waits for Off Air', async () => {
    const { store, run, output, select, inspector, enableLive } = await setup();
    const window: [number, number][] = [
      [0.1, 0.1],
      [0.5, 0.1],
      [0.5, 0.5],
    ];
    act(() => {
      run.setOnAir(false);
      store.commit(
        addMask(
          output as never,
          '00000000-0000-4000-8000-0000000000e1' as never,
          window,
        ),
      );
      const surface =
        store.getState().project.projectionArrangement.mappingSurfaces[0]!;
      store.commit(setSurfaceShape(surface.id, window));
      run.setOnAir(true);
    });
    const handles = (name: RegExp) => screen.queryAllByRole('button', { name });
    select(/^Surface 1/);
    expect(handles(/ corner, /)).toHaveLength(0);
    expect(handles(/^Surface 1, shape point/)).toHaveLength(0);
    select('Mask 1, mask');
    expect(handles(/^Mask 1, point/)).toHaveLength(0);
    expect(
      within(inspector()).getByRole('textbox', { name: 'Name' }),
    ).toBeDisabled();
    enableLive();
    expect(handles(/^Mask 1, point/)).toHaveLength(3);
    expect(
      within(inspector()).getByRole('textbox', { name: 'Name' }),
    ).toBeDisabled();
    select(/^Surface 1/);
    expect(handles(/ corner, /)).toHaveLength(4);
    expect(handles(/^Surface 1, shape point/)).toHaveLength(3);
  });
});

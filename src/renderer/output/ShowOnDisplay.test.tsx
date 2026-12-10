import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { addOutput, addSurface } from '../../domain/map-edits';
import { createProjectStore } from '../../domain/project-store';
import { fakeClient, newProject } from '../test-kit';
import { ProjectionAnnouncer } from './ProjectionAnnouncer';
import { ShowOnDisplay } from './ShowOnDisplay';
import { activityOf } from './projection-runtime';
import { fakeProjection, laptop, projector } from './test-projection';

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

async function setup(options: Parameters<typeof fakeProjection>[2] = {}) {
  const store = createProjectStore(newProject());
  const output = store.getState().project.projectionArrangement
    .outputDestinations[0]!.id as string;
  const fake = fakeProjection(store, fakeClient().client, options);
  render(
    <>
      <ShowOnDisplay store={store} runtime={fake.runtime} />
      <ProjectionAnnouncer store={store} runtime={fake.runtime} />
    </>,
  );
  await settle();
  const open = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Show on display…' }));
    return screen.getByRole('dialog', { name: 'Show on display' });
  };
  return { ...fake, store, output, open };
}

const announcement = () =>
  document.querySelector('[aria-live="assertive"] > *') ??
  document.querySelector('[aria-live="assertive"]');

const displayBox = () => screen.getByRole('combobox', { name: 'Display' });

const lines = () =>
  within(screen.getByRole('listbox'))
    .getAllByRole('option')
    .map((line) => line.textContent);

function choose(name: RegExp) {
  fireEvent.click(displayBox());
  fireEvent.click(
    within(screen.getByRole('listbox')).getByRole('option', { name }),
  );
}

describe('Show on display', () => {
  it('is a projector sign named in its tooltip', async () => {
    await setup();
    const button = screen.getByRole('button', { name: 'Show on display…' });
    expect(button).toHaveAttribute('data-tip', 'Show on display…');
    expect(button).toHaveTextContent('');
    expect(button.querySelector('svg')).not.toBeNull();
  });

  it('lists the displays in Map’s list box, no None, the editor’s marked, one that is not the editor chosen first', async () => {
    const { open } = await setup();
    open();
    expect(displayBox()).toHaveTextContent('EPSON PJ · 1920 × 1080');
    fireEvent.click(displayBox());
    expect(lines()).toEqual([
      'Built-in display · 1920 × 1200 (editor)',
      'EPSON PJ · 1920 × 1080',
    ]);
  });

  it('chooses the editor display when it is the only one, and says Escape stops', async () => {
    const { open, windows } = await setup({ displays: [laptop] });
    const dialog = open();
    expect(displayBox()).toHaveTextContent(/Built-in display.*(editor)/);
    expect(dialog).toHaveTextContent('Esc stops');
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    await settle();
    expect(windows.map((entry) => entry.displayId)).toEqual([laptop.id]);
  });

  it('says nothing about Escape when the display is not the editor one', async () => {
    const { open } = await setup();
    expect(open()).not.toHaveTextContent('Esc stops');
  });

  it('assigns the chosen display and projects on it', async () => {
    const { open, windows, saved, output, runtime } = await setup();
    open();
    choose(/Built-in display/);
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    await settle();
    expect(windows.map((entry) => entry.displayId)).toEqual([laptop.id]);
    expect(saved[output]?.displayId).toBe(laptop.id);
    expect(activityOf(runtime.getState(), output)).toBe('active');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('offers Stop projection while projecting, and says where it shows', async () => {
    const { open, windows, output, runtime } = await setup();
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    await settle();
    open();
    expect(
      screen.getByText('Output 1 is showing on EPSON PJ · 1920 × 1080.'),
    ).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Stop projection' }));
    expect(windows[0]?.closed).toBe(true);
    expect(activityOf(runtime.getState(), output)).toBe('inactive');
  });

  it('closes on Cancel and on Escape without projecting', async () => {
    const { open, windows } = await setup();
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.keyDown(open(), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(windows).toEqual([]);
  });

  it('says so when no display is connected, and cannot show', async () => {
    const { open } = await setup({ displays: [] });
    open();
    expect(screen.getByText('No display is connected.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Show' })).toBeDisabled();
  });

  it('is not offered once the arrangement has more than one output', async () => {
    const { store } = await setup();
    act(() => {
      store.commit(
        addOutput(
          '00000000-0000-4000-8000-0000000000a1' as never,
          '00000000-0000-4000-8000-0000000000a2' as never,
        ),
      );
    });
    expect(
      screen.queryByRole('button', { name: 'Show on display…' }),
    ).toBeNull();
  });

  it('is not offered once the output has a second surface', async () => {
    const { store, output } = await setup();
    act(() => {
      store.commit(
        addSurface(
          output as never,
          '00000000-0000-4000-8000-0000000000a3' as never,
        ),
      );
    });
    expect(
      screen.queryByRole('button', { name: 'Show on display…' }),
    ).toBeNull();
  });

  it('announces once when the display disconnects', async () => {
    const { open, displaysChange } = await setup();
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    await settle();
    act(() => {
      displaysChange([laptop]);
    });
    expect(
      screen.getByText('Output 1 stopped: its display disconnected.'),
    ).toBeInTheDocument();
  });

  it('names every output that stopped at once, in project order, and leaves the focus', async () => {
    const other = { ...projector, id: '303', label: 'Second PJ' };
    const { store, runtime, output, displaysChange } = await setup({
      displays: [laptop, projector, other],
    });
    const second = '00000000-0000-4000-8000-0000000000a1';
    act(() => {
      store.commit(
        addOutput(
          second as never,
          '00000000-0000-4000-8000-0000000000a2' as never,
        ),
      );
    });
    await act(async () => {
      await runtime.assign(second, other);
      await runtime.assign(output, projector);
      runtime.activate(second);
      runtime.activate(output);
    });
    const focused = document.activeElement;
    act(() => {
      displaysChange([laptop]);
    });
    expect(announcement()?.textContent).toBe(
      'Output 1 stopped: its display disconnected. Output 2 stopped: its display disconnected.',
    );
    expect(document.activeElement).toBe(focused);
  });

  it('says a stop again when it happens again', async () => {
    const { runtime, output, displaysChange } = await setup();
    const project = async () => {
      await act(async () => {
        await runtime.assign(output, projector);
        runtime.activate(output);
      });
    };
    await project();
    act(() => {
      displaysChange([laptop]);
    });
    const first = announcement();
    act(() => {
      displaysChange([laptop, projector]);
    });
    await project();
    act(() => {
      displaysChange([laptop]);
    });
    expect(announcement()).not.toBe(first);
    expect(announcement()).toHaveTextContent('Output 1 stopped');
  });

  it('says nothing when an output waiting for review loses its display', async () => {
    const { runtime, output, displaysChange } = await setup();
    await act(async () => {
      await runtime.assign(output, projector);
      runtime.activate(output);
    });
    act(() => {
      displaysChange([laptop]);
    });
    const first = announcement();
    act(() => {
      displaysChange([laptop, projector]);
    });
    expect(activityOf(runtime.getState(), output)).toBe('review');
    act(() => {
      displaysChange([laptop]);
    });
    expect(announcement()).toBe(first);
  });

  it('announces when its window is closed from outside', async () => {
    const { open, closeFromOutside, output } = await setup();
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    await settle();
    act(() => {
      closeFromOutside(output);
    });
    expect(announcement()?.textContent).toBe(
      'Output 1 stopped: its window was closed.',
    );
  });

  it('announces when projection fails', async () => {
    const { open } = await setup({ openFails: true });
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    await settle();
    expect(
      screen.getByText('Output 1: projection failed.'),
    ).toBeInTheDocument();
  });
});

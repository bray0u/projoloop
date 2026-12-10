import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import type { AddFontResult } from '../../../domain/bridge';
import { TEXT_PREVIEW_SOURCE_ID } from '../../../domain/definitions/text';
import { trialProject } from '../../../domain/trial';
import type { Trial } from '../../app/session-store';
import type { MediaStatuses } from '../../media/media-runtime';
import type { TextPreview } from '../../media/player-specs';
import { TrialPreviewProvider, type TrialPreviewRoom } from '../trial-preview';
import { addLayer, setTextParameter } from '../../../domain/edits';
import { createNewProject } from '../../../domain/new-project';
import type { LayerId, Source, SourceId } from '../../../domain/project';
import { createProjectStore } from '../../../domain/project-store';
import { newGeneratedSource } from '../../../domain/sources';
import { sequentialIds } from '../../../domain/test-ids';
import { createFontLibrary } from '../../media/font-library';
import { chooseIn, handFrames, newProject, renderScene } from '../../test-kit';
import { SourceSettings } from './SourceSettings';

const sourceId = '00000000-0000-4000-8000-000000000700' as SourceId;

function stubResizeObserver(): void {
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
}

function tab() {
  const answer: { next: AddFontResult } = { next: { kind: 'canceled' } };
  const project = createNewProject(sequentialIds());
  const store = createProjectStore(project);
  store.commit(
    addLayer(
      project.scenes[0]!.id,
      '00000000-0000-4000-8000-000000000800' as LayerId,
      newGeneratedSource('generated.text', sourceId),
    ),
  );
  const fonts = createFontLibrary({
    installed: () =>
      Promise.resolve([{ family: 'Arial' }, { family: 'Verdana' }]),
    project: {
      projectFonts: () => Promise.resolve([]),
      addFont: () => Promise.resolve(answer.next),
    },
  });
  const source = (state: ReturnType<typeof store.getState>) =>
    state.project.scenes[0]!.layers.at(-1)!.source;
  const statuses = createStore<MediaStatuses>(() => ({}));
  const previews: (TextPreview | undefined)[] = [];
  const trials: (Trial | undefined)[] = [];
  const runtime = {
    fonts,
    statuses,
    previewText: (preview: TextPreview | undefined) => {
      previews.push(preview);
    },
  };
  const room: TrialPreviewRoom = {
    client: {} as TrialPreviewRoom['client'],
    session: { setTrial: (trial) => trials.push(trial) },
    extent: { width: 16, height: 9 },
  };
  function Tab() {
    const shown: Source = useStore(store, source);
    return <SourceSettings source={shown} store={store} runtime={runtime} />;
  }
  const view = render(
    <TrialPreviewProvider value={room}>
      <Tab />
    </TrialPreviewProvider>,
  );
  const drawn = (readiness: 'loading' | 'ready') => {
    act(() => {
      statuses.setState({
        [TEXT_PREVIEW_SOURCE_ID as SourceId]: { readiness },
      });
    });
  };
  const saved = () => {
    const held = source(store.getState());
    if (held.definitionId !== 'generated.text') throw new Error('No text.');
    return held.parameters;
  };
  const undos = () => store.getState().undoStack.length;
  return { store, saved, undos, fonts, answer, previews, trials, drawn, view };
}

const box = () => screen.getByRole('textbox', { name: 'Text' });

describe('a Text layer’s Source tab', () => {
  it('takes several lines, one Undo step for a run of typing', () => {
    const { saved, undos } = tab();
    const before = undos();
    fireEvent.change(box(), { target: { value: 'One' } });
    fireEvent.change(box(), { target: { value: 'One\nTwo' } });
    expect(saved().text).toBe('One\nTwo');
    expect(undos()).toBe(before + 1);
    fireEvent.blur(box());
    fireEvent.change(box(), { target: { value: 'Three' } });
    expect(undos()).toBe(before + 2);
  });

  it('chooses an installed font from the list', async () => {
    const { saved, fonts } = tab();
    await fonts.listed();
    const list = await screen.findByRole('combobox', { name: 'Font' });
    chooseIn(list, 'installed:Verdana');
    expect(saved().font).toEqual({ from: 'installed', family: 'Verdana' });
  });

  it('takes an added font as the layer’s, and says why one was refused', async () => {
    const { saved, answer } = tab();
    const add = screen.getByRole('button', { name: 'Add font…' });
    answer.next = { kind: 'failed', reason: 'Not a font.' };
    fireEvent.click(add);
    expect(await screen.findByRole('alert')).toHaveTextContent('Not a font.');
    expect(saved().font).toEqual({ from: 'app' });
    answer.next = { kind: 'added', file: 'Bebas.ttf' };
    fireEvent.click(add);
    await waitFor(() => {
      expect(saved().font).toEqual({ from: 'added', file: 'Bebas.ttf' });
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('sets Bold, Italic and Align', () => {
    const { saved } = tab();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Bold' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Italic' }));
    fireEvent.click(screen.getByRole('button', { name: 'Right' }));
    expect(saved()).toMatchObject({
      bold: true,
      italic: true,
      align: 'right',
    });
  });

  it('shows Size and Line spacing in percent', () => {
    const { saved } = tab();
    fireEvent.change(screen.getByRole('slider', { name: 'Size (%)' }), {
      target: { value: '40' },
    });
    fireEvent.change(screen.getByRole('slider', { name: 'Line spacing (%)' }), {
      target: { value: '150' },
    });
    expect(saved()).toMatchObject({ size: 0.4, lineSpacing: 1.5 });
  });

  it('warns under Font while the chosen font is not on this computer', async () => {
    const { store, fonts } = tab();
    await act(() => fonts.listed());
    const warning = () => screen.queryByText(/not on this computer/);
    expect(warning()).toBeNull();
    act(() => {
      store.commit(
        setTextParameter(sourceId, 'font', {
          from: 'installed',
          family: 'Gone',
        }),
      );
    });
    expect(warning()).toHaveTextContent(
      'This font is not on this computer. The layer shows the app’s font until it is added or installed.',
    );
    expect(warning()).toHaveClass('hint', 'warns');
    act(() => {
      store.commit(setTextParameter(sourceId, 'font', { from: 'app' }));
    });
    expect(warning()).toBeNull();
  });

  it('lists the computer’s fonts as it opens, even for a text in the app’s', async () => {
    const { fonts } = tab();
    await waitFor(() => {
      expect(fonts.state.getState().installed).toEqual(['Arial', 'Verdana']);
    });
  });

  async function pointing() {
    const rig = tab();
    await act(() => rig.fonts.listed());
    const list = screen.getByRole('combobox', { name: 'Font' });
    const line = (value: string) =>
      screen
        .getAllByRole('option')
        .find((each) => each.dataset['value'] === value)!;
    const point = (value: string) => {
      fireEvent.mouseEnter(line(value));
    };
    const open = () => {
      fireEvent.click(list);
    };
    const escape = () => {
      fireEvent.keyDown(line('app'), { key: 'Escape' });
    };
    return { ...rig, line, point, open, escape };
  }

  it('leaves the preview alone while the Font list was never opened', async () => {
    const { previews, trials, view } = await pointing();
    view.unmount();
    expect(previews).toEqual([]);
    expect(trials).toEqual([]);
  });

  it('draws the pointed font aside, and shows it once drawn', async () => {
    const { store, previews, trials, drawn, open, point, undos } =
      await pointing();
    const before = undos();
    open();
    expect(previews.at(-1)).toEqual({ sourceId, font: { from: 'app' } });
    drawn('ready');
    expect(trials).toEqual([]);
    point('installed:Verdana');
    expect(previews.at(-1)).toEqual({
      sourceId,
      font: { from: 'installed', family: 'Verdana' },
    });
    expect(trials).toHaveLength(1);
    const tried = trialProject(store.getState().project, trials[0]!.edit!);
    expect(tried.scenes[0]!.layers.at(-1)!.source.id).toBe(
      TEXT_PREVIEW_SOURCE_ID,
    );
    expect(trials[0]!.modal).toBe(false);
    point('installed:Arial');
    expect(trials).toHaveLength(1);
    expect(undos()).toBe(before);
  });

  it('shows nothing before the pointed font is drawn', async () => {
    const { trials, drawn, open, point } = await pointing();
    open();
    point('installed:Verdana');
    drawn('loading');
    expect(trials).toEqual([]);
    drawn('ready');
    expect(trials).toHaveLength(1);
  });

  it.each(['Escape', 'a choice'])(
    'goes back to the layer’s own picture a few frames after %s',
    async (way) => {
      const frames = handFrames();
      const { previews, trials, drawn, open, point, escape, line, saved } =
        await pointing();
      open();
      drawn('ready');
      point('installed:Verdana');
      if (way === 'Escape') escape();
      else fireEvent.click(line('installed:Verdana'));
      expect(trials.at(-1)).toBeDefined();
      expect(previews.at(-1)).toBeDefined();
      frames.tick();
      frames.tick();
      expect(trials.at(-1)).toBeDefined();
      frames.tick();
      expect(trials.at(-1)).toBeUndefined();
      expect(trials).toHaveLength(2);
      expect(previews.at(-1)).toBeUndefined();
      expect(saved().font.from).toBe(way === 'Escape' ? 'app' : 'installed');
    },
  );

  it('drops the preview at once when the tab goes', async () => {
    const { previews, trials, drawn, open, point, view } = await pointing();
    open();
    drawn('ready');
    point('installed:Verdana');
    view.unmount();
    expect(trials.at(-1)).toBeUndefined();
    expect(previews.at(-1)).toBeUndefined();
  });

  it('takes a pointed font with no media and no preview to show it', () => {
    const store = createProjectStore(createNewProject(sequentialIds()));
    const source = newGeneratedSource('generated.text', sourceId);
    const view = render(<SourceSettings source={source} store={store} />);
    fireEvent.click(screen.getByRole('combobox', { name: 'Font' }));
    fireEvent.mouseEnter(screen.getByRole('option'));
    view.unmount();
    expect(screen.queryByRole('option')).toBeNull();
  });

  it('offers no binding on its color: nothing changes a text in the show', () => {
    tab();
    fireEvent.click(screen.getByRole('button', { name: 'Color' }));
    expect(screen.getByRole('group', { name: 'Color panel' })).toBeVisible();
    expect(screen.queryByRole('button', { name: /bind/i })).toBeNull();
  });
});

describe('the Source tab of a Text layer in the Inspector', () => {
  it('has no legend of icons: none of its rows has one', () => {
    stubResizeObserver();
    const base = newProject();
    const scene = base.scenes[0]!;
    const source = newGeneratedSource('generated.text', sourceId);
    renderScene({
      project: {
        ...base,
        scenes: [{ ...scene, layers: [{ ...scene.layers[0]!, source }] }],
      },
      select: 'source',
    });
    expect(box()).toBeVisible();
    expect(screen.queryByText('Put on the timeline')).toBeNull();
  });
});

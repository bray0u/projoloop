import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createStore } from 'zustand/vanilla';
import type { MediaApi } from '../../../domain/bridge';
import type { Media, MediaId } from '../../../domain/definitions/media';
import type { TextFont } from '../../../domain/definitions/text';
import {
  addLayer,
  addMediaLayer,
  relinkMedia,
  setTextParameter,
} from '../../../domain/edits';
import { createNewProject } from '../../../domain/new-project';
import type { LayerId, SourceId } from '../../../domain/project';
import { createProjectStore } from '../../../domain/project-store';
import { newGeneratedSource, newMediaSource } from '../../../domain/sources';
import { sequentialIds } from '../../../domain/test-ids';
import { projectShaders } from '../../app/project-shaders';
import { createFontLibrary } from '../../media/font-library';
import { createShaderGuard } from '../../shader-guard';
import { quietMediaApi } from '../../test-kit';
import { ShaderGuardProvider } from '../shader-guard-room';
import { differences, MissingMediaLine, usersOf } from './Locate';

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const file = (n: number, name: string, byteSize: number): Media => ({
  id: id(900 + n) as MediaId,
  name,
  kind: 'image',
  byteSize,
  location: { type: 'linked', relativePath: `../Old/${name}` },
});

const stage = file(1, 'Stage-left.png', 12_400);
const rain = file(2, 'Rain.png', 12_400);
const intro = { ...file(3, 'Intro.mp4', 9), kind: 'video' as const };
const frames: Media = {
  ...file(4, 'Frames', 0),
  kind: 'sequence',
  frames: ['f1.png'],
};

function setup(api: Partial<MediaApi> = {}, sequence = false) {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const scene = store.getState().project.scenes[0]!.id;
  store.commit(
    addMediaLayer(
      scene,
      id(801) as LayerId,
      newMediaSource('image', id(701) as SourceId, [stage])!,
      [stage],
    ),
  );
  store.commit(
    addMediaLayer(
      scene,
      id(802) as LayerId,
      newMediaSource('files', id(702) as SourceId, [rain])!,
      [rain],
    ),
  );
  store.commit(
    addMediaLayer(
      scene,
      id(803) as LayerId,
      newMediaSource('video', id(703) as SourceId, [intro])!,
      [intro],
    ),
  );
  if (sequence) {
    store.commit(
      addMediaLayer(
        scene,
        id(804) as LayerId,
        newMediaSource('sequence', id(704) as SourceId, [frames])!,
        [frames],
      ),
    );
  }
  const missing = createStore<ReadonlySet<MediaId>>(
    () =>
      new Set([stage.id, rain.id, intro.id, ...(sequence ? [frames.id] : [])]),
  );
  const relinked: string[][] = [];
  const full: MediaApi = {
    ...quietMediaApi(),
    relinkMedia: (pairs) => {
      relinked.push(pairs.map((pair) => `${pair.media.name} ${pair.found}`));
      return Promise.resolve({
        ok: true,
        media: pairs.map((pair) => ({
          ...pair.media,
          location: { type: 'linked', relativePath: '../New' },
        })),
      });
    },
    ...api,
  };
  render(<MissingMediaLine store={store} api={full} runtime={{ missing }} />);
  return { store, missing, relinked };
}

describe('what differs', () => {
  it('names the name and the size when they differ, and nothing for the same file', () => {
    expect(
      differences(stage, { id: 't', name: 'Stage-left.png', byteSize: 12_400 }),
    ).toEqual([]);
    expect(
      differences(stage, {
        id: 't',
        name: 'Stage-left v2.png',
        byteSize: 13_100,
      }),
    ).toEqual([
      'its name differs',
      'it is 13.1 KB where Stage-left.png was 12.4 KB',
    ]);
  });
});

describe('a file used twice', () => {
  function twins() {
    const store = createProjectStore(createNewProject(sequentialIds()));
    const scene = store.getState().project.scenes[0]!.id;
    const twin = { ...stage, id: id(905) as MediaId };
    store.commit(
      addMediaLayer(
        scene,
        id(801) as LayerId,
        newMediaSource('image', id(701) as SourceId, [stage])!,
        [stage],
      ),
    );
    store.commit({
      label: 'layer.add',
      change(project) {
        project.media.push(twin);
      },
    });
    store.commit(
      addLayer(
        scene,
        id(802) as LayerId,
        newMediaSource('image', id(702) as SourceId, [twin])!,
      ),
    );
    store.commit(
      addMediaLayer(
        scene,
        id(803) as LayerId,
        newMediaSource('image', id(703) as SourceId, [rain])!,
        [rain],
      ),
    );
    const missing = createStore<ReadonlySet<MediaId>>(
      () => new Set([stage.id, twin.id]),
    );
    const asked: string[][] = [];
    const api: MediaApi = {
      ...quietMediaApi(),
      locateIn: (items) => {
        asked.push(items.map((item) => item.id));
        return Promise.resolve({
          kind: 'looked',
          folderName: 'New',
          found: items.map((item) => ({
            media: item.id,
            found: { id: 't', name: item.name, byteSize: item.byteSize },
          })),
        });
      },
    };
    render(<MissingMediaLine store={store} api={api} runtime={{ missing }} />);
    return { asked };
  }

  it('names the file once and looks for it once; its review line names both layers', async () => {
    const { asked } = twins();
    const line = screen.getByRole('alert');
    expect(
      within(line).getByRole('heading', { name: '1 media file is missing' }),
    ).toBeVisible();
    expect(line).toHaveTextContent('Stage-left.png is not at its place.');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Locate…' }));
      await Promise.resolve();
    });
    expect(asked).toEqual([[stage.id]]);
    const review = screen.getByRole('dialog');
    expect(within(review).getAllByRole('listitem')).toHaveLength(1);
    expect(
      within(within(review).getByRole('listitem')).getByText(
        'Layer 2, Layer 3',
      ),
    ).toBeVisible();
  });
});

describe('the line when files are missing', () => {
  it('names them, and Dismiss hides it', () => {
    const { missing } = setup();
    const line = screen.getByRole('alert');
    expect(
      within(line).getByRole('heading', { name: '3 media files are missing' }),
    ).toBeVisible();
    expect(line).toHaveTextContent(
      'Stage-left.png, Rain.png and Intro.mp4 are not at their places.',
    );
    expect(screen.queryByRole('button', { name: 'Run again' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('alert')).toBeNull();
    act(() => {
      missing.setState(new Set(), true);
    });
    expect(screen.queryByRole('heading')).toBeNull();
  });

  it('says nothing before the media runtime starts', () => {
    const store = createProjectStore(createNewProject(sequentialIds()));
    render(
      <MissingMediaLine
        store={store}
        api={quietMediaApi()}
        runtime={undefined}
      />,
    );
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('names two files with “and”', () => {
    const { missing } = setup();
    act(() => {
      missing.setState(new Set([stage.id, rain.id]), true);
    });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Stage-left.png and Rain.png are not at their places.',
    );
  });

  it('looks in a folder for the files, not for a sequence’s folder', async () => {
    const asked: string[][] = [];
    setup(
      {
        locateIn: (items) => {
          asked.push(items.map((item) => item.name));
          return Promise.resolve({ kind: 'canceled' });
        },
      },
      true,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Locate…' }));
      await Promise.resolve();
    });
    expect(asked).toEqual([['Stage-left.png', 'Rain.png', 'Intro.mp4']]);
  });

  it('shows each line of the review as it is; Relink counts the ticked ones found', async () => {
    const { relinked } = setup({
      locateIn: () =>
        Promise.resolve({
          kind: 'looked',
          folderName: 'Clips',
          found: [
            {
              media: stage.id,
              found: { id: 't1', name: 'Stage-left.png', byteSize: 12_400 },
            },
            {
              media: rain.id,
              found: { id: 't2', name: 'Rain (1).png', byteSize: 12_400 },
            },
          ],
        }),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Locate…' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Locate missing media',
    });
    const box = (name: string) =>
      within(dialog).getByRole('checkbox', { name });
    const line = (name: string) => box(name).closest('li');
    expect(line('Stage-left.png')).toHaveClass('same');
    expect(line('Rain.png')).toHaveClass('other');
    expect(line('Intro.mp4')).toHaveClass('none');
    expect(line('Rain.png')).toHaveTextContent(
      'Found as Rain (1).png · 12.4 KB, was 12.4 KB',
    );
    expect(line('Intro.mp4')).toHaveTextContent('Not found here');
    expect(within(dialog).queryByRole('alert')).toBeNull();
    const relink = (name: string) =>
      within(dialog).getByRole('button', { name });
    expect(relink('Relink 1 file')).toHaveAttribute('aria-disabled', 'false');
    fireEvent.click(box('Stage-left.png'));
    expect(relink('Relink 0 files')).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(relink('Relink 0 files'));
    fireEvent.click(box('Stage-left.png'));
    await act(async () => {
      fireEvent.click(relink('Relink 1 file'));
      await Promise.resolve();
    });
    expect(relinked).toEqual([['Stage-left.png t1']]);
  });

  it('says why a relink failed, and keeps the review open', async () => {
    setup({
      locateIn: () =>
        Promise.resolve({
          kind: 'looked',
          folderName: 'Clips',
          found: [
            {
              media: stage.id,
              found: { id: 't1', name: 'Stage-left.png', byteSize: 12_400 },
            },
          ],
        }),
      relinkMedia: () => Promise.resolve({ ok: false, reason: 'It moved.' }),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Locate…' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Locate missing media',
    });
    await act(async () => {
      fireEvent.click(
        within(dialog).getByRole('button', { name: 'Relink 1 file' }),
      );
      await Promise.resolve();
    });
    expect(within(dialog).getByRole('alert')).toHaveTextContent('It moved.');
  });

  it('says one file in the singular', () => {
    const { missing } = setup();
    act(() => {
      missing.setState(new Set([stage.id]), true);
    });
    expect(
      screen.getByRole('heading', { name: '1 media file is missing' }),
    ).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Stage-left.png is not at its place.',
    );
  });

  it('reviews a folder: the same file ticked, another waiting, none grayed; Relink as one Undo step', async () => {
    const { store, relinked } = setup({
      locateIn: () =>
        Promise.resolve({
          kind: 'looked',
          folderName: 'Clips',
          found: [
            {
              media: stage.id,
              found: { id: 't1', name: 'Stage-left.png', byteSize: 12_400 },
            },
            {
              media: rain.id,
              found: { id: 't2', name: 'Rain (1).png', byteSize: 13_100 },
            },
            { media: intro.id, found: null },
          ],
        }),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Locate…' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Locate missing media',
    });
    expect(dialog).toHaveTextContent('Looked in Clips and its subfolders');
    const box = (name: string) =>
      within(dialog).getByRole('checkbox', { name });
    expect(box('Stage-left.png')).toBeChecked();
    expect(box('Rain.png')).not.toBeChecked();
    expect(box('Intro.mp4')).toBeDisabled();
    expect(dialog).toHaveTextContent(
      'Found as Rain (1).png · 13.1 KB, was 12.4 KB',
    );
    expect(dialog).toHaveTextContent('Layer 3 · entry 1');
    fireEvent.click(box('Rain.png'));
    await act(async () => {
      fireEvent.click(
        within(dialog).getByRole('button', { name: 'Relink 2 files' }),
      );
      await Promise.resolve();
    });
    expect(relinked).toEqual([['Stage-left.png t1', 'Rain.png t2']]);
    expect(store.getState().undoStack.at(-1)?.label).toBe('media.relink');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('who uses a missing file', () => {
  it('names each layer, and each playlist entry by its place', () => {
    const store = createProjectStore(createNewProject(sequentialIds()));
    const scene = store.getState().project.scenes[0]!.id;
    store.commit(
      addMediaLayer(
        scene,
        id(802) as LayerId,
        newMediaSource('files', id(702) as SourceId, [stage, rain, stage])!,
        [stage, rain],
      ),
    );
    expect(usersOf(store.getState().project, stage.id)).toEqual([
      'Layer 2 · entry 1',
      'Layer 2 · entry 3',
    ]);
  });
});

describe('who uses a missing file, by kind', () => {
  it('names the layer of an image, a video and an image sequence, and no other', () => {
    const store = createProjectStore(createNewProject(sequentialIds()));
    const scene = store.getState().project.scenes[0]!.id;
    for (const [n, family, item] of [
      [1, 'image', stage],
      [2, 'video', intro],
      [3, 'sequence', frames],
    ] as const) {
      store.commit(
        addMediaLayer(
          scene,
          id(810 + n) as LayerId,
          newMediaSource(family, id(710 + n) as SourceId, [item])!,
          [item],
        ),
      );
    }
    const project = store.getState().project;
    expect(usersOf(project, stage.id)).toEqual(['Layer 2']);
    expect(usersOf(project, intro.id)).toEqual(['Layer 3']);
    expect(usersOf(project, frames.id)).toEqual(['Layer 4']);
  });
});

describe('relinkMedia', () => {
  it('puts the same items at their new places as one Undo step', () => {
    const store = createProjectStore(createNewProject(sequentialIds()));
    const scene = store.getState().project.scenes[0]!.id;
    store.commit(
      addMediaLayer(
        scene,
        id(801) as LayerId,
        newMediaSource('image', id(701) as SourceId, [stage])!,
        [stage],
      ),
    );
    const moved = {
      ...stage,
      byteSize: 1,
      location: { type: 'linked' as const, relativePath: '../New/a.png' },
    };
    store.commit(relinkMedia([moved, { ...rain }]));
    expect(store.getState().project.media).toEqual([moved]);
    store.undo();
    expect(store.getState().project.media).toEqual([stage]);
  });
});

describe('the line when fonts are missing', () => {
  function texts(chosen: TextFont[], missingMedia: Media[] = []) {
    const base = createNewProject(sequentialIds());
    const store = createProjectStore(base);
    chosen.forEach((font, n) => {
      const sourceId = id(720 + n) as SourceId;
      store.commit(
        addLayer(
          base.scenes[0]!.id,
          id(820 + n) as LayerId,
          newGeneratedSource('generated.text', sourceId),
        ),
      );
      store.commit(setTextParameter(sourceId, 'font', font));
    });
    store.commit({
      label: 'layer.add',
      change(project) {
        project.media.push(...missingMedia);
      },
    });
    let asked = 0;
    const fonts = createFontLibrary({
      installed: () => {
        asked++;
        return Promise.resolve([{ family: 'Arial' }]);
      },
      project: {
        projectFonts: () => Promise.resolve([{ file: 'Here.ttf', url: 'u' }]),
        addFont: () => Promise.resolve({ kind: 'canceled' }),
      },
    });
    const missing = createStore<ReadonlySet<MediaId>>(
      () => new Set(missingMedia.map((item) => item.id)),
    );
    render(
      <MissingMediaLine
        store={store}
        api={quietMediaApi()}
        runtime={{ missing, fonts }}
      />,
    );
    return { fonts, asked: () => asked };
  }

  const gone: TextFont = { from: 'installed', family: 'Gone' };

  it('names each missing font once, and Dismiss hides it', async () => {
    const { fonts } = texts([
      gone,
      gone,
      { from: 'installed', family: 'Arial' },
      { from: 'added', file: 'Here.ttf' },
      { from: 'added', file: 'Lost.otf' },
    ]);
    await act(() => fonts.listed());
    const line = screen.getByRole('alert');
    expect(
      within(line).getByRole('heading', { name: '2 fonts are missing' }),
    ).toBeVisible();
    expect(line).toHaveTextContent(
      'Gone and Lost are not on this computer. Their text layers show the app’s font until they are added or installed.',
    );
    expect(screen.queryByRole('button', { name: 'Locate…' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('is one line with the missing media', async () => {
    const { fonts } = texts([gone], [stage]);
    await act(() => fonts.listed());
    const line = screen.getByRole('alert');
    expect(
      within(line).getByRole('heading', { name: '1 media file is missing' }),
    ).toBeVisible();
    expect(line).toHaveTextContent('Stage-left.png is not at its place.');
    expect(line).toHaveTextContent('Gone is not on this computer.');
    expect(screen.getByRole('button', { name: 'Locate…' })).toBeVisible();
  });

  it('does not look for fonts when every text is in the app’s', () => {
    const { asked } = texts([{ from: 'app' }]);
    expect(asked()).toBe(0);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('held Custom shaders in the warning', () => {
  function held(
    found: boolean,
    shaders: number[] = [1, 2],
    missing: MediaId[] = [],
  ) {
    const store = createProjectStore(createNewProject(sequentialIds()));
    const scene = store.getState().project.scenes[0]!.id;
    if (missing.length > 0) {
      store.commit(
        addMediaLayer(
          scene,
          id(801) as LayerId,
          newMediaSource('image', id(701) as SourceId, [stage])!,
          [stage],
        ),
      );
    }
    for (const n of shaders) {
      store.commit(
        addLayer(
          scene,
          id(810 + n) as LayerId,
          newGeneratedSource('generated.shader', id(710 + n) as SourceId),
        ),
      );
    }
    const guard = createShaderGuard(
      {},
      {
        shadersTrying: () => Promise.resolve(found),
        saveShadersTrying: () => Promise.resolve(),
      },
      projectShaders(createStore(() => ({ project: { store } }))),
    );
    render(
      <ShaderGuardProvider value={guard}>
        <MissingMediaLine
          store={store}
          api={quietMediaApi()}
          runtime={{
            missing: createStore<ReadonlySet<MediaId>>(() => new Set(missing)),
          }}
        />
      </ShaderGuardProvider>,
    );
    return { guard };
  }

  it('says nothing while no shader is held', async () => {
    held(false);
    await act(() => Promise.resolve());
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('names each held shader by its scene and layer; Run again releases them all', async () => {
    const { guard } = held(true);
    const line = await screen.findByRole('alert');
    expect(
      within(line).getByRole('heading', {
        name: '2 custom shaders are held off',
      }),
    ).toBeVisible();
    expect(line).toHaveTextContent(
      'Scene 1 · Layer 2 and Scene 1 · Layer 3 draw nothing until Run again.',
    );
    fireEvent.click(within(line).getByRole('button', { name: 'Run again' }));
    expect(guard.held.getState()).toEqual([]);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('names one held shader alone, with Run again as the main button', async () => {
    held(true, [1]);
    const line = await screen.findByRole('alert');
    expect(
      within(line).getByRole('heading', {
        name: '1 custom shader is held off',
      }),
    ).toBeVisible();
    expect(line).toHaveTextContent(
      'Scene 1 · Layer 2 draws nothing until Run again.',
    );
    expect(within(line).getByRole('button', { name: 'Run again' })).toHaveClass(
      'btn-primary',
    );
  });

  it('comes after a missing file: one line, Locate as the main button', async () => {
    held(true, [1], [stage.id]);
    const line = await screen.findByRole('alert');
    expect(
      within(line).getByRole('heading', { name: '1 media file is missing' }),
    ).toBeVisible();
    expect(line).toHaveTextContent('Stage-left.png is not at its place.');
    expect(line).toHaveTextContent('draws nothing until Run again.');
    expect(within(line).getByRole('button', { name: 'Run again' })).toHaveClass(
      'btn-normal',
    );
    expect(within(line).getByRole('button', { name: 'Locate…' })).toHaveClass(
      'btn-primary',
    );
  });

  it('can be dismissed: the layers still wait', async () => {
    const { guard } = held(true);
    const line = await screen.findByRole('alert');
    fireEvent.click(within(line).getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(guard.held.getState()).toEqual([id(711), id(712)]);
  });
});

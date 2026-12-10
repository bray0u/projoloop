import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { ReadLutResult } from '../../domain/bridge';
import { addEffect, setEffectFile } from '../../domain/effect-edits';
import type { Effect, EffectId } from '../../domain/project';
import { createProjectStore } from '../../domain/project-store';
import { testId } from '../../domain/test-ids';
import { newProject } from '../test-kit';
import { createTableFeed, filesOf, useTableFeed } from './table-feed';

const TABLE = ['LUT_3D_SIZE 2', ...Array<string>(8).fill('0 0 0')].join('\n');

function setUp(answers: Record<string, ReadLutResult>) {
  const store = createProjectStore(newProject());
  const layer = store.getState().project.scenes[0]?.layers[0];
  if (!layer) throw new Error('No layer.');
  const fx = testId(900) as EffectId;
  store.commit(addEffect(layer.id, 'color.lut', fx));
  const reads: string[] = [];
  const sent: [string, number | undefined][] = [];
  const feed = createTableFeed({
    store,
    api: {
      readLut: (file) => {
        reads.push(file);
        return Promise.resolve(answers[file] ?? { kind: 'missing' });
      },
    },
    client: { table: (file, table) => sent.push([file, table?.size]) },
  });
  const choose = (file: string | undefined) =>
    store.commit(setEffectFile({ id: fx }, file));
  const status = (file: string) => feed.statuses.getState().get(file);
  return { store, feed, reads, sent, choose, status };
}

const settle = () => new Promise((done) => setTimeout(done, 0));

describe('the table feed', () => {
  it('reads a chosen file once, and sends its table', async () => {
    const { store, reads, sent, choose, status } = setUp({
      'Media/Warm.cube': { kind: 'read', text: TABLE },
    });
    choose('Media/Warm.cube');
    expect(status('Media/Warm.cube')).toEqual({ state: 'reading' });
    await settle();
    choose('Media/Warm.cube');
    const layer = store.getState().project.scenes[0]?.layers[0];
    if (!layer) throw new Error('No layer.');
    store.commit(addEffect(layer.id, 'color.lut', testId(901) as EffectId));
    expect(reads).toEqual(['Media/Warm.cube']);
    expect(sent).toEqual([['Media/Warm.cube', 2]]);
    expect(status('Media/Warm.cube')).toEqual({ state: 'ready' });
  });

  it('says a file is missing, or why a table is refused, and sends none', async () => {
    const { sent, choose, status } = setUp({
      'Media/Bad.cube': { kind: 'read', text: 'LUT_3D_SIZE 2' },
      'Media/Far.cube': { kind: 'refused', reason: 'Outside.' },
    });
    choose('Media/Gone.cube');
    await settle();
    expect(status('Media/Gone.cube')).toEqual({ state: 'missing' });
    choose('Media/Bad.cube');
    await settle();
    expect(status('Media/Bad.cube')).toEqual({
      state: 'invalid',
      reason: 'The table has 0 lines, not 8.',
    });
    choose('Media/Far.cube');
    await settle();
    expect(status('Media/Far.cube')).toEqual({
      state: 'invalid',
      reason: 'Outside.',
    });
    expect(sent.filter(([, size]) => size !== undefined)).toEqual([]);
  });

  it('lets a table go once no effect reads it, and all of them on close', async () => {
    const { feed, sent, choose, status } = setUp({
      'Media/A.cube': { kind: 'read', text: TABLE },
      'Media/B.cube': { kind: 'read', text: TABLE },
    });
    choose('Media/A.cube');
    await settle();
    choose('Media/B.cube');
    expect(sent.at(-1)).toEqual(['Media/A.cube', undefined]);
    expect(status('Media/A.cube')).toBeUndefined();
    await settle();
    feed.dispose();
    expect(sent.at(-1)).toEqual(['Media/B.cube', undefined]);
  });

  it('drops a read that ends after its file went', async () => {
    const { sent, choose } = setUp({
      'Media/A.cube': { kind: 'read', text: TABLE },
    });
    choose('Media/A.cube');
    choose(undefined);
    await settle();
    expect(sent).toEqual([['Media/A.cube', undefined]]);
  });

  it('sends nothing for a read that ends after close', async () => {
    const { feed, sent, choose } = setUp({
      'Media/A.cube': { kind: 'read', text: TABLE },
    });
    choose('Media/A.cube');
    feed.dispose();
    await settle();
    expect(sent).toEqual([['Media/A.cube', undefined]]);
  });

  it('finds the files of layers and of scene effects', () => {
    const project = newProject();
    const scene = project.scenes[0];
    if (!scene) throw new Error('No scene.');
    const lut = (file: string) =>
      ({ definitionId: 'color.lut', file }) as unknown as Effect;
    const found = filesOf({
      scenes: [
        {
          ...scene,
          effects: [lut('Media/S.cube')],
          layers: scene.layers.map((layer) => ({
            ...layer,
            effects: [lut('Media/L.cube')],
          })),
        },
      ],
    });
    expect([...found].toSorted()).toEqual(['Media/L.cube', 'Media/S.cube']);
  });
});

describe('the open project’s feed', () => {
  it('reads while the project is open, chooses through main, and lets go on close', async () => {
    const store = createProjectStore(newProject());
    const layer = store.getState().project.scenes[0]?.layers[0];
    if (!layer) throw new Error('No layer.');
    const fx = testId(900) as EffectId;
    store.commit(addEffect(layer.id, 'color.lut', fx));
    store.commit(setEffectFile({ id: fx }, 'Media/A.cube'));
    const sent: [string, boolean][] = [];
    const luts = {
      chooseLut: () =>
        Promise.resolve({ kind: 'chosen', file: 'Media/B.cube' } as const),
      readLut: () => Promise.resolve({ kind: 'read', text: TABLE } as const),
    };
    const client = {
      table: (file: string, table: unknown) =>
        sent.push([file, table !== undefined]),
    };
    const { result, unmount } = renderHook(() =>
      useTableFeed({ store, luts }, client),
    );
    await act(settle);
    expect(result.current.statuses.getState().get('Media/A.cube')).toEqual({
      state: 'ready',
    });
    expect(await result.current.choose()).toEqual({
      kind: 'chosen',
      file: 'Media/B.cube',
    });
    unmount();
    expect(sent).toEqual([
      ['Media/A.cube', true],
      ['Media/A.cube', false],
    ]);
  });
});

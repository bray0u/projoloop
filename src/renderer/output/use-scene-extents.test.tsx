import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renameOutput, setRenderSize } from '../../domain/map-edits';
import { createProjectStore } from '../../domain/project-store';
import { fakeClient, newProject } from '../test-kit';
import { fakeProjection, laptop, projector } from './test-projection';
import { useSceneExtents } from './use-scene-extents';

describe('useSceneExtents', () => {
  it('keeps the same object while no size moves, and makes a new one when one does', async () => {
    const store = createProjectStore(newProject());
    const twin = { ...projector, id: '303', label: 'Second PJ' };
    const { runtime } = fakeProjection(store, fakeClient().client, {
      displays: [laptop, projector, twin],
    });
    const output =
      store.getState().project.projectionArrangement.outputDestinations[0]!.id;
    await act(async () => {
      await runtime.assign(output, projector);
    });
    const { result } = renderHook(() =>
      useSceneExtents(store, runtime, undefined),
    );
    const first = result.current;
    act(() => {
      store.commit(renameOutput(output, 'Front'));
    });
    await act(async () => {
      await runtime.assign(output, twin);
    });
    expect(result.current).toBe(first);
    act(() => {
      store.commit(setRenderSize(output, { width: 1280, height: 720 }));
    });
    expect(result.current).not.toBe(first);
    expect(result.current.fallback).toEqual({ width: 1280, height: 720 });
  });
});

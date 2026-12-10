import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setLayerSetting } from '../../domain/edits';
import { createNewProject } from '../../domain/new-project';
import { sequentialIds } from '../../domain/test-ids';
import { createSessionStore } from '../app/session-store';
import { usePreviewCover, useTriedProject } from './preview-cover';

const made = vi.fn(() => 'blob:kept');
const revoked = vi.fn();
let frames: (() => void)[] = [];
beforeEach(() => {
  made.mockClear();
  revoked.mockClear();
  frames = [];
  vi.stubGlobal('URL', { createObjectURL: made, revokeObjectURL: revoked });
  vi.stubGlobal('requestAnimationFrame', (tick: () => void) => {
    frames.push(tick);
    return frames.length;
  });
});

const frame = () => {
  act(() => {
    frames.shift()?.();
  });
};

function setup(picture: Blob | undefined) {
  let give: (still: Blob | undefined) => void = () => undefined;
  const still = vi.fn(
    () =>
      new Promise<Blob | undefined>((resolve) => {
        give = resolve;
      }),
  );
  const client = { still };
  const hook = renderHook(
    ({ open }: { open: boolean }) => usePreviewCover(client, 'scene-1', open),
    { initialProps: { open: false } },
  );
  return {
    hook,
    still,
    taken: async () => {
      await act(async () => {
        give(picture);
        await Promise.resolve();
      });
    },
  };
}

describe('usePreviewCover', () => {
  it('takes nothing while no picker previews: the trial may draw', () => {
    const { hook, still } = setup(new Blob());
    expect(hook.result.current).toEqual({ ready: true, picture: undefined });
    expect(still).not.toHaveBeenCalled();
  });

  it('keeps the preview’s picture before the trial draws, and lets it go on close', async () => {
    const { hook, still, taken } = setup(new Blob());
    hook.rerender({ open: true });
    expect(still).toHaveBeenCalledWith('scene-1', 960);
    expect(hook.result.current.ready).toBe(false);
    await taken();
    expect(hook.result.current).toEqual({ ready: true, picture: 'blob:kept' });
    hook.rerender({ open: false });
    expect(hook.result.current).toEqual({ ready: true, picture: 'blob:kept' });
    frame();
    frame();
    expect(hook.result.current.picture).toBe('blob:kept');
    expect(revoked).not.toHaveBeenCalled();
    frame();
    expect(revoked).toHaveBeenCalledWith('blob:kept');
    expect(hook.result.current).toEqual({ ready: true, picture: undefined });
  });

  it('keeps the new picture of a picker opened again before the old one goes', async () => {
    const { hook, taken } = setup(new Blob());
    hook.rerender({ open: true });
    await taken();
    hook.rerender({ open: false });
    made.mockReturnValueOnce('blob:again');
    hook.rerender({ open: true });
    await taken();
    frame();
    frame();
    frame();
    expect(revoked).toHaveBeenCalledWith('blob:kept');
    expect(hook.result.current).toEqual({ ready: true, picture: 'blob:again' });
  });

  it('keeps no picture that comes after the picker closed', async () => {
    const { hook, taken } = setup(new Blob());
    hook.rerender({ open: true });
    hook.rerender({ open: false });
    await taken();
    expect(made).not.toHaveBeenCalled();
    expect(hook.result.current).toEqual({ ready: true, picture: undefined });
  });

  it('lets the trial draw when no picture could be taken', async () => {
    const { hook, taken } = setup(undefined);
    hook.rerender({ open: true });
    await taken();
    expect(hook.result.current).toEqual({ ready: true, picture: undefined });
    expect(made).not.toHaveBeenCalled();
  });

  it('lets the trial draw when taking the picture failed', async () => {
    const still = vi.fn(() => Promise.reject(new Error('Lost the device.')));
    const client = { still };
    const hook = renderHook(() => usePreviewCover(client, 'scene-1', true));
    await act(async () => {
      await Promise.resolve();
    });
    expect(hook.result.current).toEqual({ ready: true, picture: undefined });
  });
});

describe('useTriedProject', () => {
  it('leaves the trial’s project out until the preview’s picture is kept; none with no trial', async () => {
    const project = createNewProject(sequentialIds());
    const layer = project.scenes[0]!.layers[0]!;
    const session = createSessionStore();
    let give: (still: Blob | undefined) => void = () => undefined;
    const client = {
      still: vi.fn(
        () =>
          new Promise<Blob | undefined>((resolve) => {
            give = resolve;
          }),
      ),
    };
    const hook = renderHook(() =>
      useTriedProject(session, client, 'scene-1', project),
    );
    expect(hook.result.current.tried).toBeUndefined();
    act(() => {
      session.setTrial({
        edit: setLayerSetting(layer.id, 'opacity', 0.5),
        modal: true,
      });
    });
    expect(hook.result.current.tried).toBeUndefined();
    await act(async () => {
      give(new Blob());
      await Promise.resolve();
    });
    expect(hook.result.current.tried?.scenes[0]!.layers[0]!.opacity).toBe(0.5);
  });
});

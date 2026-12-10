import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createStore } from 'zustand/vanilla';
import { createNewProject } from '../../domain/new-project';
import { toRenderSnapshot } from '../../domain/render-snapshot';
import { sequentialIds } from '../../domain/test-ids';
import { fakeClient } from '../test-kit';
import { Preview } from './Preview';

beforeEach(() => {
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
});

describe('the preview under a kept picture', () => {
  it('lays the picture over the canvas, unnamed, the canvas keeping its name and size', () => {
    const { client } = fakeClient();
    const project = createNewProject(sequentialIds());
    const snapshot = toRenderSnapshot(project, project.scenes[0]!.id, {
      width: 1920,
      height: 1080,
    })!;
    const { container } = render(
      <Preview
        sceneName="Scene 1"
        snapshot={snapshot}
        client={client}
        cover="blob:kept"
      />,
    );
    const canvas = screen.getByRole('img', { name: 'Preview of Scene 1' });
    const cover = container.querySelector('img.preview-cover');
    expect(canvas.tagName).toBe('CANVAS');
    expect(cover).toHaveAttribute('alt', '');
    expect(cover).toHaveAttribute('src', 'blob:kept');
    expect(cover?.getAttribute('style')).toBe(canvas.getAttribute('style'));
    expect(canvas.compareDocumentPosition(cover!)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });
});

describe('the render drawn in the preview, a hidden mark', () => {
  it('names the render the worker last drew there, none before', () => {
    const { client } = fakeClient();
    const drawn = createStore<string | undefined>(() => undefined);
    const project = createNewProject(sequentialIds());
    const snapshot = toRenderSnapshot(project, project.scenes[0]!.id, {
      width: 1920,
      height: 1080,
    })!;
    render(
      <Preview
        sceneName="Scene 1"
        snapshot={snapshot}
        client={{ ...client, drawn }}
      />,
    );
    const canvas = screen.getByRole('img', { name: 'Preview of Scene 1' });
    expect(canvas).not.toHaveAttribute('data-drawn');
    act(() => {
      drawn.setState('scene-1#preview', true);
    });
    expect(canvas).toHaveAttribute('data-drawn', 'scene-1#preview');
  });
});

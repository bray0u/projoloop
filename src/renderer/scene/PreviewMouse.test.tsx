import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createNewProject } from '../../domain/new-project';
import { createProjectStore } from '../../domain/project-store';
import { newGeneratedSource } from '../../domain/sources';
import { sequentialIds } from '../../domain/test-ids';
import {
  ControlsProvider,
  type ControlsScope,
} from '../bindings/controls-scope';
import { createEngine } from '../controls/engine';
import { moveMouse, restMouse } from '../controls/move-mouse';
import { PreviewMouse } from './PreviewMouse';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const READS = 'void mainImage(out vec4 c, in vec2 p) { c = iMouse; }';
const PLAIN = 'void mainImage(out vec4 c, in vec2 p) { c = vec4(1.0); }';

function setup(code = READS) {
  const store = createProjectStore(createNewProject(sequentialIds()));
  store.commit({
    label: 'layer.add',
    change(draft) {
      const layer = draft.scenes[0]!.layers[0]!;
      const source = newGeneratedSource('generated.shader', layer.source.id);
      if (source.definitionId !== 'generated.shader') throw new Error('Kind.');
      source.parameters.code = code;
      layer.source = source;
    },
  });
  const engine = createEngine();
  const refresh = vi.fn();
  const scope = {
    runtime: { engine, refresh },
    store,
  } as unknown as ControlsScope;
  const project = () => store.getState().project;
  const id = project().scenes[0]!.layers[0]!.source.id;
  return { store, engine, refresh, scope, project, id };
}

describe('the shader mouse from the preview', () => {
  it('writes the three settings as live values and shows them, the project untouched', () => {
    const { scope, engine, refresh, project, id } = setup();
    const before = project();
    moveMouse(scope, id, { x: 0.25, y: 0.75, down: true });
    expect(engine.live(project())).toMatchObject({
      values: { [`${id}/mouseX`]: 0.25, [`${id}/mouseY`]: 0.75 },
      switches: { [`${id}/mouseDown`]: true },
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(project()).toBe(before);
  });

  it('shows nothing again when nothing moved', () => {
    const { scope, refresh, id } = setup();
    moveMouse(scope, id, { x: 0.25, y: 0.75, down: true });
    moveMouse(scope, id, { x: 0.25, y: 0.75, down: true });
    expect(refresh).toHaveBeenCalledTimes(1);
    moveMouse(scope, id, { x: 0.25, y: 0.75, down: false });
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('puts the mouse back where it is saved when asked, and says so once', () => {
    const { scope, engine, refresh, project, id } = setup();
    restMouse(scope, id);
    expect(refresh).not.toHaveBeenCalled();
    moveMouse(scope, id, { x: 0.25, y: 0.75, down: true });
    restMouse(scope, id);
    expect(engine.live(project())).toMatchObject({ values: {}, switches: {} });
    expect(refresh).toHaveBeenCalledTimes(2);
    restMouse(scope, 'gone');
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  const shown = (
    made: ReturnType<typeof setup>,
    controls = true,
    off = false,
  ) => {
    vi.spyOn(
      HTMLCanvasElement.prototype,
      'getBoundingClientRect',
    ).mockReturnValue({ left: 0, top: 0, width: 200, height: 100 } as DOMRect);
    const view = render(
      <ControlsProvider value={controls ? made.scope : undefined}>
        <canvas />
        <PreviewMouse
          scene={made.project().scenes[0]!}
          selection={undefined}
          off={off}
        />
      </ControlsProvider>,
    );
    return view.container.querySelector<HTMLElement>('.mouse-overlay');
  };

  it('takes a press on the picture for the shader that uses the mouse', () => {
    const made = setup();
    const overlay = shown(made)!;
    overlay.setPointerCapture = vi.fn();
    fireEvent.pointerDown(overlay, { clientX: 50, clientY: 25 });
    expect(made.engine.live(made.project()).values).toEqual({
      [`${made.id}/mouseX`]: 0.25,
      [`${made.id}/mouseY`]: 0.75,
    });
    fireEvent.doubleClick(overlay);
    expect(made.engine.live(made.project()).values).toEqual({});
  });

  it('is not there when no shader uses the mouse, or with no controls', () => {
    expect(shown(setup(PLAIN))).toBeNull();
    cleanup();
    expect(shown(setup(), false)).toBeNull();
    cleanup();
    expect(shown(setup(), true, true)).toBeNull();
  });
});

import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { newBinding, targetSpec } from '../../domain/bindings';
import { KEYBOARD, type BindingId } from '../../domain/definitions/controls';
import { createNewProject } from '../../domain/new-project';
import { onAirGuard } from '../../domain/on-air';
import { createProjectStore } from '../../domain/project-store';
import { sequentialIds } from '../../domain/test-ids';
import { createScenePictures } from '../pictures/scene-pictures';
import { entrySelection, SceneBar } from './SceneBar';
import { createStageScenes } from '../arrange/stage-scenes';
import { createSessionStore } from '../app/session-store';
import {
  enter,
  field,
  groupAction,
  handlerErrorsOf,
  pressGroupAction,
  quietPicturesApi,
  renderScene,
  type,
} from '../test-kit';

class QuietResizeObserver {
  observe() {
    return undefined;
  }
  disconnect() {
    return undefined;
  }
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', QuietResizeObserver);
});

const bar = () => screen.getByRole('navigation', { name: 'Scenes' });
const chip = (name: string) => within(bar()).getByRole('tab', { name });
const names = (view: ReturnType<typeof renderScene>) =>
  view.store.getState().project.scenes.map((scene) => scene.name);
const addScene = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Add scene' }));
};
const frame = () => document.querySelector<HTMLElement>('.scene-frame')!;
const tools = () => frame().querySelector<HTMLElement>('.scene-tools')!;
const act1 = (scene: string, action: string) => {
  pressGroupAction(frame(), `Actions for ${scene}`, action);
};

describe('the scene bar', () => {
  it('adds Scene 2, shows it, and has its name ready to type', () => {
    const view = renderScene();
    addScene();
    expect(names(view)).toEqual(['Scene 1', 'Scene 2']);
    expect(chip('Scene 1')).toHaveAttribute('aria-selected', 'false');
    expect(field('Scene name')).toHaveFocus();
    expect(field('Scene name')).toHaveValue('Scene 2');
    enter(field('Scene name'), 'Drop');
    expect(names(view)).toEqual(['Scene 1', 'Drop']);
    expect(chip('Drop')).toHaveAttribute('aria-selected', 'true');
    expect(chip('Drop')).toHaveFocus();
  });

  it('shows the chosen scene, its layers, and previews it', () => {
    const view = renderScene();
    addScene();
    fireEvent.keyDown(field('Scene name'), { key: 'Escape' });
    fireEvent.click(chip('Scene 1'));
    const first = view.store.getState().project.scenes[0]!;
    expect(chip('Scene 1')).toHaveAttribute('aria-selected', 'true');
    expect(chip('Scene 2')).toHaveAttribute('aria-selected', 'false');
    expect(view.calls.shown.at(-1)?.sceneId).toBe(first.id);
    expect(view.session.getState().selection).toEqual({
      kind: 'layer',
      id: first.layers[0]!.id,
    });
  });

  it('has the shown scene’s actions in its frame, not among the tabs', () => {
    renderScene();
    addScene();
    fireEvent.keyDown(field('Scene name'), { key: 'Escape' });
    expect(
      within(frame()).getByRole('group', { name: 'Actions for Scene 2' }),
    ).toBeVisible();
    expect(
      screen.queryByRole('group', { name: 'Actions for Scene 1' }),
    ).toBeNull();
    expect(
      [
        ...within(bar()).getAllByRole('tab'),
        ...within(bar()).getAllByRole('button'),
      ].map(
        (button) => button.getAttribute('aria-label') ?? button.textContent,
      ),
    ).toEqual(['Scene 1', 'Scene 2', 'Add scene']);
  });

  it('types a new scene’s name in its tab', () => {
    renderScene();
    addScene();
    const typing = field('Scene name').closest('[role="tab"]');
    expect(typing).toHaveAttribute('aria-selected', 'true');
    expect(bar()).toContainElement(field('Scene name'));
    fireEvent.keyDown(field('Scene name'), { key: 'Escape' });
    expect(chip('Scene 2')).toHaveAttribute('aria-selected', 'true');
  });

  it('has no head row: Play / Pause then the actions top the left column, above Scene effects', () => {
    renderScene();
    const play = within(tools()).getByRole('button', { name: 'Playing' });
    const actions = within(tools()).getByRole('group', {
      name: 'Actions for Scene 1',
    });
    expect(
      play.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const column = frame().querySelector('.layers-column')!;
    expect(column.firstElementChild).toBe(tools());
    expect(
      within(column as HTMLElement).getByRole('region', {
        name: 'Scene effects',
      }),
    ).toBeVisible();
    expect(within(frame()).queryByText('Scene 1')).toBeNull();
  });

  it('renames the shown scene in its own tab; Enter saves', () => {
    const view = renderScene();
    act1('Scene 1', 'Rename');
    expect(field('Scene name')).toHaveFocus();
    expect(bar()).toContainElement(field('Scene name'));
    expect(field('Scene name').closest('[role="tab"]')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    enter(field('Scene name'), '  Intro ');
    expect(names(view)).toEqual(['Intro']);
    expect(chip('Intro')).toHaveFocus();
    expect(view.store.getState().undoStack).toHaveLength(1);
  });

  it('renames a scene by a double-click on its chip, shown or not', () => {
    const view = renderScene();
    addScene();
    fireEvent.keyDown(field('Scene name'), { key: 'Escape' });
    fireEvent.doubleClick(chip('Scene 1'));
    expect(field('Scene name')).toHaveValue('Scene 1');
    enter(field('Scene name'), 'Intro');
    expect(names(view)).toEqual(['Intro', 'Scene 2']);
    expect(chip('Intro')).toHaveAttribute('aria-selected', 'true');
  });

  it('Escape keeps the old name, and so does the same name', () => {
    const view = renderScene();
    act1('Scene 1', 'Rename');
    type(field('Scene name'), 'Intro');
    fireEvent.keyDown(field('Scene name'), { key: 'a' });
    expect(field('Scene name')).toHaveValue('Intro');
    fireEvent.keyDown(field('Scene name'), { key: 'Escape' });
    expect(chip('Scene 1')).toHaveFocus();
    act1('Scene 1', 'Rename');
    fireEvent.keyDown(field('Scene name'), { key: 'Enter' });
    expect(names(view)).toEqual(['Scene 1']);
    expect(view.store.getState().revision).toBe(0);
  });

  it('leaving the box saves the name, without taking the focus back', () => {
    const view = renderScene();
    act1('Scene 1', 'Rename');
    type(field('Scene name'), 'Intro');
    fireEvent.blur(field('Scene name'));
    expect(names(view)).toEqual(['Intro']);
    expect(chip('Intro')).not.toHaveFocus();
  });

  it('refuses an empty name: says why and keeps the box; leaving it gives up', () => {
    const view = renderScene();
    act1('Scene 1', 'Rename');
    enter(field('Scene name'), '   ');
    expect(field('Scene name')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('name');
    type(field('Scene name'), ' ');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(field('Scene name')).toHaveAttribute('aria-invalid', 'false');
    fireEvent.blur(field('Scene name'));
    expect(names(view)).toEqual(['Scene 1']);
    expect(chip('Scene 1')).toBeVisible();
  });

  it('duplicates the shown scene and shows the copy', () => {
    const view = renderScene();
    act1('Scene 1', 'Duplicate');
    expect(names(view)).toEqual(['Scene 1', 'Scene 1 copy']);
    expect(chip('Scene 1 copy')).toHaveAttribute('aria-selected', 'true');
  });

  it('deletes the shown scene and shows the one that took its place', () => {
    const view = renderScene();
    addScene();
    fireEvent.keyDown(field('Scene name'), { key: 'Escape' });
    act1('Scene 2', 'Delete');
    expect(names(view)).toEqual(['Scene 1']);
    expect(chip('Scene 1')).toHaveAttribute('aria-selected', 'true');
    act(() => {
      view.store.undo();
    });
    fireEvent.click(chip('Scene 1'));
    act1('Scene 1', 'Delete');
    expect(names(view)).toEqual(['Scene 2']);
    expect(chip('Scene 2')).toHaveAttribute('aria-selected', 'true');
  });

  it('asks before deleting a scene with a bound layer, and takes the binding along', () => {
    const view = renderScene();
    addScene();
    fireEvent.keyDown(field('Scene name'), { key: 'Escape' });
    act(() => {
      const project = view.store.getState().project;
      const target = {
        kind: 'visibility',
        layer: project.scenes.at(-1)!.layers[0]!.id,
      } as const;
      const binding = newBinding({
        id: '00000000-0000-4000-8000-000000000801' as BindingId,
        controller: KEYBOARD,
        control: { type: 'key', code: 'KeyS' },
        spec: targetSpec(project, target)!,
      });
      view.store.commit({
        label: 'binding.add',
        change(draft) {
          draft.bindings.push(binding);
        },
      });
    });
    act1('Scene 2', 'Delete');
    expect(names(view)).toEqual(['Scene 1', 'Scene 2']);
    const question = screen.getByRole('dialog', { name: 'Delete Scene 2?' });
    expect(question).toHaveTextContent('Also removes 1 binding:');
    fireEvent.click(within(question).getByRole('button', { name: 'Delete' }));
    expect(names(view)).toEqual(['Scene 1']);
    expect(view.store.getState().project.bindings).toEqual([]);
    expect(chip('Scene 1')).toHaveAttribute('aria-selected', 'true');
  });

  it('deletes the last of three scenes and shows the one before it', () => {
    const view = renderScene();
    for (let added = 0; added < 2; added += 1) {
      addScene();
      fireEvent.keyDown(field('Scene name'), { key: 'Escape' });
    }
    expect(chip('Scene 3')).toHaveAttribute('aria-selected', 'true');
    act1('Scene 3', 'Delete');
    expect(names(view)).toEqual(['Scene 1', 'Scene 2']);
    expect(chip('Scene 2')).toHaveAttribute('aria-selected', 'true');
  });

  it('shows a scene with its top layer selected, the last in the list', () => {
    const scene = createNewProject(sequentialIds()).scenes[0]!;
    const bottom = scene.layers[0]!;
    const top = { ...bottom, id: 'top' as typeof bottom.id };
    expect(entrySelection({ ...scene, layers: [bottom, top] })).toEqual({
      kind: 'layer',
      id: 'top',
    });
    expect(entrySelection({ ...scene, layers: [] })).toBeUndefined();
  });

  it('opens the rename box with no problem shown', () => {
    renderScene();
    act1('Scene 1', 'Rename');
    expect(field('Scene name')).toHaveAttribute('aria-invalid', 'false');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('leaves the Undo and Redo keys to the text of the rename box', () => {
    renderScene();
    act1('Scene 1', 'Rename');
    expect(field('Scene name')).toHaveAttribute('data-uncommitted');
  });

  it('Escape, then the box losing the focus in the same step as it goes away, still keeps the old name', () => {
    const view = renderScene();
    act1('Scene 1', 'Rename');
    const box = field('Scene name');
    type(box, 'Intro');
    act(() => {
      fireEvent.keyDown(box, { key: 'Escape' });
      fireEvent.blur(box);
    });
    expect(names(view)).toEqual(['Scene 1']);
  });

  it('duplicates nothing, and stays, when the project refuses the edit', () => {
    const view = renderScene();
    act(() => {
      view.store.setGuard(onAirGuard({ editing: 'locked', liveEdit: [] }));
    });
    expect(
      handlerErrorsOf(() => {
        act1('Scene 1', 'Duplicate');
      }),
    ).toEqual([]);
    expect(names(view)).toEqual(['Scene 1']);
    expect(chip('Scene 1')).toHaveAttribute('aria-selected', 'true');
  });

  it('shows Delete in the danger color', () => {
    renderScene();
    addScene();
    fireEvent.keyDown(field('Scene name'), { key: 'Escape' });
    expect(groupAction(frame(), 'Actions for Scene 2', 'Delete')).toHaveClass(
      'danger',
    );
  });

  it('keeps the last scene and says why', () => {
    const view = renderScene();
    const remove = groupAction(frame(), 'Actions for Scene 1', 'Delete');
    expect(remove).toHaveAttribute('aria-disabled', 'true');
    expect(remove).toHaveAccessibleDescription(
      'A project keeps at least one scene.',
    );
    fireEvent.click(remove);
    expect(names(view)).toEqual(['Scene 1']);
  });

  it('moves between the chips with the arrow keys, and scrolls with the wheel', () => {
    renderScene();
    addScene();
    fireEvent.keyDown(field('Scene name'), { key: 'Escape' });
    chip('Scene 1').focus();
    const moved = fireEvent.keyDown(chip('Scene 1'), { key: 'ArrowRight' });
    expect(moved).toBe(false);
    expect(chip('Scene 2')).toHaveFocus();
    expect(fireEvent.keyDown(chip('Scene 2'), { key: 'a' })).toBe(true);
    const strip = chip('Scene 1').closest('.tab-list')!;
    fireEvent.wheel(strip, { deltaY: 40 });
    expect(strip.scrollLeft).toBe(40);
  });

  it('has no Inspector / Timeline switch: the Timeline is an Inspector tab', () => {
    renderScene();
    expect(
      screen.queryByRole('group', { name: 'Views of this scene' }),
    ).toBeNull();
    expect(chip('Scene 1')).toBeVisible();
  });

  it('renders the running show’s scenes beside the shown one', () => {
    const view = renderScene();
    expect(view.calls.rendered.at(-1)).toEqual([
      view.store.getState().project.scenes[0]!.id,
    ]);
  });

  it('renders the scenes the stage shows at its cursor, Off Air only', () => {
    for (const onAir of [false, true]) {
      const stageScenes = createStageScenes();
      const view = renderScene({ stageScenes, onAir });
      addScene();
      const { scenes, projectionArrangement } = view.store.getState().project;
      const [first, second] = scenes.map((scene) => scene.id);
      const surface = projectionArrangement.mappingSurfaces[0]!.id;
      act(() => {
        stageScenes.setState(new Map([[surface, first!]]), true);
      });
      expect(view.calls.rendered.at(-1)).toEqual(
        onAir ? [second] : [second, first],
      );
      view.unmount();
    }
  });
});

describe('a scene chip', () => {
  it('shows the scene’s picture once it has one, and its name alone before', async () => {
    const project = createNewProject(sequentialIds());
    const scene = project.scenes[0]!;
    const store = createProjectStore(project);
    const pictures = createScenePictures({
      api: quietPicturesApi(),
      projectId: project.projectId,
      urls: { make: () => 'blob:picture', free: () => undefined },
    });
    render(
      <SceneBar
        project={project}
        scene={scene}
        store={store}
        session={createSessionStore()}
        newId={sequentialIds(1000)}
        pictures={pictures}
        clock={undefined}
      />,
    );
    expect(chip('Scene 1').querySelector('img')).toBeNull();
    await act(async () => {
      await pictures.load(project.scenes);
      pictures.took(scene, new Blob(['p']));
    });
    expect(chip('Scene 1').querySelector('img')).toHaveAttribute(
      'src',
      'blob:picture',
    );
    expect(chip('Scene 1').querySelector('img')).toHaveAttribute(
      'draggable',
      'false',
    );
  });
});

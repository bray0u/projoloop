import { act, fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { addBinding, addController } from '../../domain/binding-edits';
import { allTargets, newBinding, targetKey } from '../../domain/bindings';
import {
  KEYBOARD,
  OSC,
  type BindingId,
  type ControllerId,
} from '../../domain/definitions/controls';
import type { Project } from '../../domain/project';
import {
  bindingText,
  standardOf,
  summaryRest,
  targetText,
  valueText,
} from './binding-words';
import { ControlsProvider } from './controls-scope';
import { SceneView } from '../scene/SceneView';
import { fakeOsc, moved, pad } from '../controls/test-devices';
import { OSC_OFF } from '../../domain/osc';
import {
  groupAction,
  handFrames,
  liveLineOf,
  newProject,
  quietMediaApi,
  renderScene,
  chooseIn,
} from '../test-kit';

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const MIDI = id(60) as ControllerId;
const PAD = id(61) as ControllerId;

const inspector = () =>
  screen.getByRole('complementary', { name: 'Inspector' });
const oldLiveLine = () => screen.queryByText(/^Live:/);

const labels = (store: ReturnType<typeof renderScene>['store']) =>
  store.getState().undoStack.map((entry) => entry.label);

function scene(select: 'layer' | 'source' = 'layer', project?: Project) {
  const view = renderScene({
    select,
    controls: true,
    ...(project ? { project } : {}),
  });
  const open = (setting: string) => {
    const bind = within(inspector()).getByRole('button', {
      name: `Bind: ${setting}`,
    });
    if (bind.getAttribute('aria-expanded') !== 'true') fireEvent.click(bind);
  };
  const learn = (setting: string) => {
    open(setting);
    const another = within(inspector()).queryByRole('button', {
      name: 'Bind another control',
    });
    if (another) fireEvent.click(another);
    return screen.getByRole('group', { name: /^Bind: Layer 1 › / });
  };
  const key = (code: string, down = true) => {
    act(() => {
      view.devices.key(code, down);
    });
  };
  const bindings = () => view.store.getState().project.bindings;
  return { ...view, open, learn, key, bindings };
}

describe('Bind from an OSC message', () => {
  it('binds the address of the first message on the OSC controller, as a button when it was one', async () => {
    const osc = fakeOsc({ ...OSC_OFF, on: true, state: 'listening' });
    const view = renderScene({ select: 'layer', controls: true, osc });
    await act(async () => {
      await Promise.resolve();
    });
    fireEvent.click(
      within(inspector()).getByRole('button', { name: 'Bind: Visible' }),
    );
    act(() => {
      osc.send('/go', 1, true);
    });
    expect(view.store.getState().project.bindings[0]).toMatchObject({
      controller: OSC,
      control: { type: 'osc', address: '/go' },
      input: 'momentary',
    });
    expect(view.store.getState().project.controllers).toEqual([]);
  });
});

describe('Bind beside a setting', () => {
  it('listens to every device and binds the first control touched, with the defaults', () => {
    const { learn, key, bindings, store } = scene();
    const panel = learn('Visible');
    expect(within(panel).getByRole('status')).toHaveTextContent(
      'Operate one control on any controller or the keyboard. Escape cancels.',
    );
    expect(within(panel).queryByRole('alert')).toBeNull();
    key('KeyQ');
    expect(bindings()).toHaveLength(1);
    expect(bindings()[0]).toMatchObject({
      behavior: 'toggle',
      control: { code: 'KeyQ' },
    });
    expect(labels(store)).toEqual(['binding.add']);
    const list = within(inspector()).getByRole('list', {
      name: 'Bindings on Visible',
    });
    expect(
      within(list).getByRole('button', {
        name: 'Q (Computer keyboard) · Toggle',
      }),
    ).toHaveTextContent('QToggle');
    expect(screen.queryByRole('group', { name: /^Bind:/ })).toBeNull();
    const settings = within(inspector()).getByRole('group', {
      name: 'Binding Q → Layer 1 › Visible',
    });
    expect(
      within(settings).getByRole('button', { name: 'Reassign control' }),
    ).toBeVisible();
    expect(
      within(inspector()).queryByRole('button', { name: /^Also bound/ }),
    ).toBeNull();
  });

  it('Cancel and Escape close without a change', () => {
    const { learn, key, bindings } = scene();
    let panel = learn('Opacity (%)');
    fireEvent.click(within(panel).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('group', { name: /^Bind:/ })).toBeNull();
    panel = learn('Opacity (%)');
    key('Escape');
    expect(screen.queryByRole('group', { name: /^Bind:/ })).toBeNull();
    expect(bindings()).toEqual([]);
    expect(panel).not.toBeInTheDocument();
  });

  it('refuses a reserved key and an exact duplicate with the reason, and keeps listening', () => {
    const { learn, key, bindings } = scene();
    let panel = learn('Visible');
    key('KeyT');
    expect(within(panel).getByRole('alert')).toHaveTextContent(
      'T is kept by Projoloop.',
    );
    expect(bindings()).toEqual([]);
    expect(within(panel).getByRole('status')).toBeVisible();
    key('KeyQ');
    expect(bindings()).toHaveLength(1);
    panel = learn('Visible');
    key('KeyQ');
    expect(within(panel).getByRole('alert')).toHaveTextContent(
      'This control already drives this setting.',
    );
    expect(bindings()).toHaveLength(1);
    key('KeyW');
    expect(bindings().map((binding) => binding.control)).toEqual([
      { type: 'key', code: 'KeyQ' },
      { type: 'key', code: 'KeyW' },
    ]);
  });

  it('a control bound elsewhere is added, never replaced; a mark lists the other places as links', () => {
    const { learn, key, bindings, store, opened } = scene();
    learn('Opacity (%)');
    key('KeyQ');
    expect(bindings()[0]).toMatchObject({ behavior: 'fixed' });
    learn('Visible');
    key('KeyQ');
    expect(bindings().map((binding) => binding.target.kind)).toEqual([
      'setting',
      'visibility',
    ]);
    expect(labels(store)).toEqual(['binding.add', 'binding.add']);
    const name = 'Also bound in 1 other place';
    const mark = () => within(inspector()).getByRole('button', { name });
    const list = () => within(inspector()).queryByRole('list', { name });
    expect(mark()).toHaveTextContent('1');
    expect(mark()).toHaveAttribute('data-tip', name);
    expect(mark()).toHaveAttribute('aria-expanded', 'false');
    expect(list()).toBeNull();
    fireEvent.click(mark());
    expect(mark()).toHaveAttribute('aria-expanded', 'true');
    expect(within(list()!).getAllByRole('listitem')).toHaveLength(1);
    fireEvent.keyDown(list()!, { key: 'Escape' });
    expect(list()).toBeNull();
    expect(mark()).toHaveFocus();
    fireEvent.click(mark());
    fireEvent.keyDown(list()!, { key: 'ArrowDown' });
    expect(list()).not.toBeNull();
    fireEvent.click(
      within(list()!).getByRole('button', { name: 'Layer 1 › Opacity (%)' }),
    );
    expect(opened).toEqual([bindings()[0]!.id]);
    expect(list()).toBeNull();
    fireEvent.click(mark());
    const remove = within(list()!).getByRole('button', {
      name: 'Remove binding: Layer 1 › Opacity (%)',
    });
    expect(remove).toHaveAttribute('data-tip', 'Remove binding');
    fireEvent.click(remove);
    expect(bindings().map((binding) => binding.target.kind)).toEqual([
      'visibility',
    ]);
    expect(
      within(inspector()).queryByRole('button', { name: /^Also bound/ }),
    ).toBeNull();
  });

  it('the mark counts every other place, and its list closes when the focus leaves', () => {
    const { learn, key, store } = scene();
    learn('Opacity (%)');
    key('KeyQ');
    const angle = allTargets(store.getState().project).find((entry) =>
      targetKey(entry.target).endsWith('/angle'),
    );
    act(() => {
      store.commit(
        addBinding(
          newBinding({
            id: id(92) as BindingId,
            controller: KEYBOARD,
            control: { type: 'key', code: 'KeyQ' },
            spec: angle!,
          }),
        ),
      );
    });
    learn('Visible');
    key('KeyQ');
    const name = 'Also bound in 2 other places';
    const mark = within(inspector()).getByRole('button', { name });
    expect(mark).toHaveTextContent('2');
    fireEvent.click(mark);
    const list = within(inspector()).getByRole('list', { name });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    fireEvent.blur(mark, {
      relatedTarget: within(list).getAllByRole('button')[0],
    });
    expect(list).toBeInTheDocument();
    fireEvent.blur(mark, { relatedTarget: document.body });
    expect(list).not.toBeInTheDocument();
  });

  it('shows the live value under the row while a controller holds one, playing too; a binding’s settings close and open in place', () => {
    const frames = handFrames();
    const { learn, key } = scene();
    learn('Opacity (%)');
    key('KeyQ');
    frames.tick();
    expect(liveLineOf('Opacity')).toBeNull();
    const bind = () =>
      within(inspector()).getByRole('button', { name: 'Bind: Opacity (%)' });
    expect(bind()).toHaveClass('on');
    expect(bind()).not.toHaveClass('driving');
    key('KeyQ');
    frames.tick();
    expect(bind()).toHaveClass('driving');
    expect(liveLineOf('Opacity')).toHaveTextContent('100 %');
    expect(liveLineOf('Opacity')).toHaveAttribute('data-tip', 'Controller');
    expect(oldLiveLine()).toBeNull();
    const row = within(inspector()).getByRole('button', {
      name: 'Q (Computer keyboard) · Fixed value',
    });
    const card = within(inspector()).getByRole('group', {
      name: 'Binding Q → Layer 1 › Opacity (%)',
    });
    const settings = () =>
      within(card).queryByRole('combobox', { name: 'Behavior' });
    const actions = () =>
      within(card).queryByRole('group', { name: /^Actions for/ });
    expect(row).toHaveAttribute('aria-expanded', 'true');
    expect(settings()).toBeVisible();
    expect(actions()).toBeVisible();
    fireEvent.click(row);
    expect(row).toHaveAttribute('aria-expanded', 'false');
    expect(settings()).toBeNull();
    expect(actions()).toBeNull();
    fireEvent.click(row);
    expect(settings()).toBeVisible();
    fireEvent.click(
      within(card).getByRole('button', { name: 'Delete binding' }),
    );
    fireEvent.click(
      within(card).getByRole('button', { name: 'Confirm delete' }),
    );
    frames.tick();
    expect(liveLineOf('Opacity')).toBeNull();
  });
});

describe('Learn on MIDI and game controllers', () => {
  function withControllers() {
    const project = newProject();
    const view = scene('layer', project);
    act(() => {
      view.store.commit(addController(MIDI, 'midi', 'Pads'));
      view.store.commit(addController(PAD, 'gamepad', 'Pad'));
    });
    return view;
  }

  it('takes a paired MIDI controller; a Control Change is a knob, an endless encoder is chosen afterward', async () => {
    const view = withControllers();
    const runtime = view.controls!;
    await act(async () => {
      await runtime.connectMidi();
      view.devices.plugInput('in');
      await runtime.pair(MIDI, {
        kind: 'midi',
        input: { id: 'in', name: 'in' },
        output: null,
      });
    });
    view.learn('Opacity (%)');
    act(() => {
      view.devices.midi('in', [0xb0, 7, 3]);
    });
    expect(view.bindings()[0]).toMatchObject({
      controller: MIDI,
      control: { type: 'cc', number: 7 },
      input: 'absolute',
      behavior: 'absolute',
      encoding: null,
    });
    const settings = within(inspector()).getByRole('group', {
      name: /^Binding .* → Layer 1 › Opacity \(%\)$/,
    });
    chooseIn(
      within(settings).getByRole('combobox', { name: 'Reports as' }),
      'relative',
    );
    expect(view.bindings()[0]).toMatchObject({
      input: 'relative',
      behavior: 'relative',
      encoding: 'twos-complement',
    });
    chooseIn(
      within(settings).getByRole('combobox', { name: 'Encoder type' }),
      'binary-offset',
    );
    expect(view.bindings()[0]).toMatchObject({ encoding: 'binary-offset' });
  });

  it('a knob on an on/off setting is bound as a press, never as an encoder', async () => {
    const view = withControllers();
    const runtime = view.controls!;
    await act(async () => {
      await runtime.connectMidi();
      view.devices.plugInput('in');
      await runtime.pair(MIDI, {
        kind: 'midi',
        input: { id: 'in', name: 'in' },
        output: null,
      });
    });
    view.learn('Visible');
    act(() => {
      view.devices.midi('in', [0xb0, 7, 127]);
    });
    expect(view.bindings()[0]).toMatchObject({
      input: 'momentary',
      behavior: 'toggle',
      encoding: null,
    });
  });

  it('binds a device new to the project: adds its controller and pairs it, one Undo step', async () => {
    const frames = handFrames();
    const view = scene();
    const runtime = view.controls!;
    await act(async () => {
      await runtime.connectMidi();
      view.devices.plugInput('in', 'Launchpad');
      view.devices.plugOutput('out', 'Launchpad');
    });
    view.learn('Visible');
    await act(async () => {
      view.devices.midi('in', [0x90, 36, 100]);
      await Promise.resolve();
    });
    const project = view.store.getState().project;
    const added = project.controllers[0]!;
    expect(added).toMatchObject({ kind: 'midi', name: 'Launchpad' });
    expect(project.bindings[0]).toMatchObject({
      controller: added.id,
      control: { type: 'note', number: 36 },
    });
    expect(labels(view.store)).toEqual(['binding.add']);
    expect(runtime.state.getState().pairings[added.id]).toEqual({
      kind: 'midi',
      input: { id: 'in', name: 'Launchpad' },
      output: { id: 'out', name: 'Launchpad' },
    });
    act(() => {
      view.devices.midi('in', [0x90, 36, 100]);
    });
    frames.tick();
    expect(liveLineOf('Visible')).toHaveTextContent('Off');
    expect(oldLiveLine()).toBeNull();
  });

  it('a stick is bound in Rate mode; a stick can’t drive an on/off setting, a trigger does as a press', async () => {
    const view = withControllers();
    const runtime = view.controls!;
    await act(async () => {
      view.devices.setPads([pad(0)]);
      await runtime.pair(PAD, { kind: 'gamepad', model: 'Xbox Controller' });
    });
    view.learn('Opacity (%)');
    act(() => {
      view.devices.setPads([moved(pad(0), { axis: [2, 0.8] })]);
      view.devices.frame(0);
    });
    expect(view.bindings()[0]).toMatchObject({
      control: { type: 'axis', index: 2 },
      mode: 'rate',
      input: 'absolute',
    });
    const mode = within(inspector()).getByRole('combobox', { name: 'Mode' });
    expect(mode).toHaveValue('rate');
    chooseIn(mode, 'absolute');
    expect(view.bindings()[0]).toMatchObject({ mode: 'absolute' });
    const panel = view.learn('Visible');
    act(() => {
      view.devices.setPads([moved(pad(0), { axis: [3, 0.9] })]);
      view.devices.frame(16);
    });
    expect(within(panel).getByRole('alert')).toHaveTextContent(
      'This control can’t drive this setting.',
    );
    expect(view.bindings()).toHaveLength(1);
    act(() => {
      view.devices.setPads([moved(pad(0), { button: [7, 0.6] })]);
      view.devices.frame(32);
    });
    expect(view.bindings()[1]).toMatchObject({
      control: { type: 'button', index: 7 },
      input: 'momentary',
      behavior: 'toggle',
      mode: null,
    });
  });

  it('a stick’s card names its Mode; the live line follows the stick while held', async () => {
    const frames = handFrames();
    const view = withControllers();
    const runtime = view.controls!;
    await act(async () => {
      view.devices.setPads([pad(0)]);
      await runtime.pair(PAD, { kind: 'gamepad', model: 'Xbox Controller' });
    });
    const stick = (raw: number, time: number) => {
      act(() => {
        view.devices.setPads([moved(pad(0), { axis: [1, raw] })]);
        view.devices.frame(time);
      });
    };
    view.learn('Opacity (%)');
    stick(-0.8, 0);
    stick(0, 16);
    const card = within(inspector()).getByRole('group', {
      name: /^Binding .* → Layer 1 › Opacity \(%\)$/,
    });
    const line = (mode: string) =>
      within(card).getByRole('button', {
        name: `Left stick vertical (Pad) · ${mode}`,
      });
    expect(line('Rate')).toHaveTextContent('Rate');
    const speed = within(card).getByRole('slider', {
      name: 'Speed per second (%)',
    });
    expect(speed).toHaveValue('566');
    fireEvent.change(speed, { target: { value: '0' } });
    expect(view.bindings()[0]).toMatchObject({ step: 0.01 });
    const live = () => {
      frames.tick();
      return liveLineOf('Opacity');
    };
    chooseIn(within(card).getByRole('combobox', { name: 'Mode' }), 'absolute');
    expect(line('Absolute')).toHaveTextContent('Absolute');
    stick(-1, 32);
    expect(live()).toHaveTextContent('100 %');
    stick(0, 48);
    expect(live()).toBeNull();
    chooseIn(
      within(card).getByRole('combobox', { name: 'Mode' }),
      'deflection',
    );
    expect(line('Deflection')).toHaveTextContent('Deflection');
    stick(1, 64);
    expect(live()).toHaveTextContent('50 %');
    expect(oldLiveLine()).toBeNull();
  });

  it('names controls by the standard layout unless a connected pad lacks it', async () => {
    const view = withControllers();
    const runtime = view.controls!;
    expect(standardOf(runtime, PAD)).toBe(true);
    await act(async () => {
      view.devices.setPads([{ ...pad(0), mapping: '' }]);
      await runtime.pair(PAD, { kind: 'gamepad', model: 'Xbox Controller' });
    });
    expect(standardOf(runtime, PAD)).toBe(false);
  });

  it('an analog trigger on a number follows its position', async () => {
    const view = withControllers();
    const runtime = view.controls!;
    await act(async () => {
      view.devices.setPads([pad(0)]);
      await runtime.pair(PAD, { kind: 'gamepad', model: 'Xbox Controller' });
    });
    view.learn('Opacity (%)');
    act(() => {
      view.devices.setPads([moved(pad(0), { button: [7, 0.6] })]);
      view.devices.frame(0);
    });
    expect(view.bindings()[0]).toMatchObject({
      control: { type: 'button', index: 7 },
      input: 'absolute',
      behavior: 'absolute',
      mode: 'deflection',
    });
  });
});

describe('the Bind button of a row', () => {
  const bind = (setting: string) =>
    within(inspector()).getByRole('button', { name: `Bind: ${setting}` });
  const listening = () =>
    screen.queryByRole('group', { name: /^Bind: Layer 1 › / });

  it('listens at once with nothing bound, and closes when nothing gets bound', () => {
    const { bindings } = scene();
    expect(bind('Opacity (%)')).toHaveAttribute('aria-expanded', 'false');
    expect(bind('Opacity (%)')).toHaveAttribute(
      'data-tip',
      'Bind: Opacity (%)',
    );
    expect(bind('Opacity (%)').querySelector('svg')).not.toBeNull();
    fireEvent.click(bind('Opacity (%)'));
    expect(bind('Opacity (%)')).toHaveAttribute('aria-expanded', 'true');
    expect(listening()).toBeVisible();
    fireEvent.click(
      within(listening()!).getByRole('button', { name: 'Cancel' }),
    );
    expect(listening()).toBeNull();
    expect(bind('Opacity (%)')).toHaveAttribute('aria-expanded', 'false');
    expect(bindings()).toEqual([]);
  });

  it('shows the bound control in place of the knob, and lists the bindings when opened', () => {
    const { learn, key, open } = scene();
    fireEvent.click(
      within(learn('Opacity (%)')).getByRole('button', { name: 'Cancel' }),
    );
    learn('Opacity (%)');
    key('KeyQ');
    expect(listening()).toBeNull();
    expect(bind('Opacity (%)').querySelector('svg')).toBeNull();
    expect(bind('Opacity (%)').querySelector('.bound-glyph')).toHaveTextContent(
      'Q',
    );
    const list = within(inspector()).getByRole('list', {
      name: 'Bindings on Opacity (%)',
    });
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    const another = within(inspector()).getByRole('button', {
      name: 'Bind another control',
    });
    fireEvent.click(bind('Opacity (%)'));
    expect(
      within(inspector()).queryByRole('list', {
        name: 'Bindings on Opacity (%)',
      }),
    ).toBeNull();
    expect(another).not.toBeInTheDocument();
    open('Opacity (%)');
    expect(listening()).toBeNull();
    fireEvent.click(
      within(inspector()).getByRole('button', { name: 'Bind another control' }),
    );
    fireEvent.click(
      within(listening()!).getByRole('button', { name: 'Cancel' }),
    );
    expect(bind('Opacity (%)')).toHaveAttribute('aria-expanded', 'true');
  });

  it('keeps one panel open at a time, React’s or Bind’s', () => {
    scene();
    const react = within(inspector()).getByRole('button', {
      name: 'React: Opacity (%)',
    });
    fireEvent.click(react);
    expect(
      screen.getByRole('group', { name: 'Reaction: Opacity (%)' }),
    ).toBeVisible();
    fireEvent.click(bind('Visible'));
    expect(
      screen.queryByRole('group', { name: 'Reaction: Opacity (%)' }),
    ).toBeNull();
    expect(react).toHaveAttribute('aria-expanded', 'false');
    expect(listening()).toBeVisible();
    fireEvent.click(bind('Opacity (%)'));
    expect(bind('Visible')).toHaveAttribute('aria-expanded', 'false');
    expect(bind('Opacity (%)')).toHaveAttribute('aria-expanded', 'true');
    expect(
      screen.getAllByRole('group', { name: /^Bind: Layer 1 › / }),
    ).toHaveLength(1);
  });

  it('opens the panel of a binding that is asked for', () => {
    const view = scene();
    const spec = allTargets(view.store.getState().project).find(
      (entry) => targetKey(entry.target) === `${view.layer().id}/opacity`,
    )!;
    const made = newBinding({
      id: id(91) as BindingId,
      controller: KEYBOARD,
      control: { type: 'key', code: 'KeyZ' },
      spec,
    });
    act(() => {
      view.store.commit(addBinding(made));
    });
    expect(bind('Opacity (%)')).toHaveAttribute('aria-expanded', 'false');
    view.rerender(
      <ControlsProvider
        value={{
          runtime: view.controls!,
          store: view.store,
          newId: () => id(99),
          shownBinding: { id: made.id },
          showBinding: () => undefined,
        }}
      >
        <SceneView
          store={view.store}
          session={view.session}
          client={view.client}
          media={quietMediaApi()}
          previewShown
          onAir={false}
        />
      </ControlsProvider>,
    );
    expect(bind('Opacity (%)')).toHaveAttribute('aria-expanded', 'true');
    const card = within(inspector()).getByRole('button', {
      name: 'Z (Computer keyboard) · Fixed value',
    });
    expect(card).toHaveAttribute('aria-expanded', 'true');
    expect(card).toHaveFocus();
  });

  it('leaves the shown binding alone in a list that does not hold it', () => {
    const view = scene();
    const target = (end: string) =>
      allTargets(view.store.getState().project).find((entry) =>
        targetKey(entry.target).endsWith(end),
      )!;
    const shown = newBinding({
      id: id(91) as BindingId,
      controller: KEYBOARD,
      control: { type: 'key', code: 'KeyZ' },
      spec: target('/opacity'),
    });
    const other = newBinding({
      id: id(92) as BindingId,
      controller: KEYBOARD,
      control: { type: 'key', code: 'KeyY' },
      spec: target('/visible'),
    });
    act(() => {
      view.store.commit(addBinding(shown));
      view.store.commit(addBinding(other));
    });
    view.rerender(
      <ControlsProvider
        value={{
          runtime: view.controls!,
          store: view.store,
          newId: () => id(99),
          shownBinding: { id: shown.id },
          showBinding: () => undefined,
        }}
      >
        <SceneView
          store={view.store}
          session={view.session}
          client={view.client}
          media={quietMediaApi()}
          previewShown
          onAir={false}
        />
      </ControlsProvider>,
    );
    const errors: unknown[] = [];
    const listen = (event: ErrorEvent) => {
      errors.push(event.error);
      event.preventDefault();
    };
    window.addEventListener('error', listen);
    fireEvent.click(bind('Visible'));
    window.removeEventListener('error', listen);
    expect(errors).toEqual([]);
    expect(
      within(inspector()).getByRole('button', {
        name: 'Y (Computer keyboard) · Toggle',
      }),
    ).toHaveAttribute('aria-expanded', 'false');
  });
});

const sign = (row: string) =>
  within(screen.getByRole('navigation', { name: 'Layers' })).queryByRole(
    'button',
    { name: `Bindings of ${row}` },
  );
const pointedList = (row: string) =>
  screen.queryByRole('tooltip', { name: `Bindings of ${row}` });
const modal = (row: string) =>
  screen.queryByRole('dialog', { name: `Bindings of ${row}` });

describe('the Bind sign of a row in the Layers panel', () => {
  it('shows on the row whose own setting is bound; a layer’s line counts its source’s too', () => {
    const { learn, key, store } = scene();
    expect(sign('Layer 1')).toBeNull();
    learn('Opacity (%)');
    key('KeyQ');
    expect(sign('Layer 1')).toBeVisible();
    expect(sign('Layer 1')!.querySelector('svg')).not.toBeNull();
    const angle = allTargets(store.getState().project).find((entry) =>
      targetKey(entry.target).endsWith('/angle'),
    )!;
    act(() => {
      store.commit(
        addBinding(
          newBinding({
            id: id(93) as BindingId,
            controller: KEYBOARD,
            control: { type: 'key', code: 'KeyW' },
            spec: angle,
          }),
        ),
      );
    });
    expect(sign('Gradient')).toBeNull();
    fireEvent.mouseEnter(sign('Layer 1')!);
    expect(
      within(pointedList('Layer 1')!).getAllByRole('listitem'),
    ).toHaveLength(2);
  });

  it('lists the bindings while pointed at or focused', () => {
    const { learn, key } = scene();
    learn('Opacity (%)');
    key('KeyQ');
    learn('Visible');
    key('KeyW');
    expect(pointedList('Layer 1')).toBeNull();
    fireEvent.mouseEnter(sign('Layer 1')!);
    const list = pointedList('Layer 1')!;
    expect(list.style.position).toBe('fixed');
    const lines = within(list).getAllByRole('listitem');
    expect(lines.map((line) => line.textContent)).toEqual([
      'Q (Computer keyboard) · Fixed value → Layer 1 › Opacity (%)',
      'W (Computer keyboard) · Toggle → Layer 1 › Visible',
    ]);
    expect(within(list).queryByRole('button')).toBeNull();
    fireEvent.mouseLeave(sign('Layer 1')!);
    expect(pointedList('Layer 1')).toBeNull();
    fireEvent.focus(sign('Layer 1')!);
    expect(pointedList('Layer 1')).not.toBeNull();
    fireEvent.blur(sign('Layer 1')!);
    expect(pointedList('Layer 1')).toBeNull();
  });

  it('opens the same list as a modal, with Go to setting and remove', () => {
    const { learn, key, bindings, opened } = scene();
    learn('Opacity (%)');
    key('KeyQ');
    learn('Visible');
    key('KeyW');
    expect(sign('Layer 1')).toHaveAttribute('aria-haspopup', 'dialog');
    fireEvent.mouseEnter(sign('Layer 1')!);
    fireEvent.click(sign('Layer 1')!);
    expect(pointedList('Layer 1')).toBeNull();
    const dialog = modal('Layer 1')!;
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(2);
    const remove = within(dialog).getByRole('button', {
      name: 'Remove binding: Q (Computer keyboard) to Layer 1 › Opacity (%)',
    });
    expect(remove).toHaveAttribute('data-tip', 'Remove binding');
    fireEvent.click(remove);
    expect(bindings().map((binding) => binding.target.kind)).toEqual([
      'visibility',
    ]);
    expect(within(modal('Layer 1')!).getAllByRole('listitem')).toHaveLength(1);
    fireEvent.click(
      within(modal('Layer 1')!).getByRole('button', {
        name: 'Go to setting: W (Computer keyboard)',
      }),
    );
    expect(opened).toEqual([bindings()[0]!.id]);
    expect(modal('Layer 1')).toBeNull();
    fireEvent.click(sign('Layer 1')!);
    fireEvent.click(
      within(modal('Layer 1')!).getByRole('button', { name: 'Close' }),
    );
    expect(modal('Layer 1')).toBeNull();
    expect(pointedList('Layer 1')).toBeNull();
  });

  it('gives the focus to its row when the last binding goes, and stays closed when Undo brings it back', () => {
    const { learn, key, store } = scene();
    learn('Opacity (%)');
    key('KeyQ');
    const focusAndPress = (button: HTMLElement) => {
      button.focus();
      fireEvent.click(button);
    };
    focusAndPress(sign('Layer 1')!);
    focusAndPress(
      within(modal('Layer 1')!).getByRole('button', {
        name: /^Remove binding: Q /,
      }),
    );
    expect(sign('Layer 1')).toBeNull();
    const layers = screen.getByRole('navigation', { name: 'Layers' });
    expect(layers).toContainElement(document.activeElement as HTMLElement);
    expect(document.activeElement).toHaveAccessibleName('Layer 1, Gradient');
    act(() => {
      store.undo();
    });
    expect(sign('Layer 1')).toBeVisible();
    expect(modal('Layer 1')).toBeNull();
  });
});

describe('deleting what a binding uses', () => {
  it('asks first, naming the binding; it goes with the layer and Undo restores both', () => {
    const { learn, key, store, opened, bindings } = scene();
    learn('Visible');
    key('KeyQ');
    const actions = () => groupAction(inspector(), 'Layer actions', 'Delete');
    const layers = () => store.getState().project.scenes[0]!.layers;
    const question = () =>
      screen.getByRole('dialog', { name: 'Delete Layer 1?' });
    const remove = actions();
    expect(remove).toHaveAttribute('aria-disabled', 'false');
    fireEvent.click(remove);
    expect(question()).toHaveTextContent('Also removes 1 binding:');
    expect(question().querySelector('li')).toHaveTextContent(
      'Q (Computer keyboard) → Layer 1 › Visible',
    );
    const cancel = within(question()).getByRole('button', { name: 'Cancel' });
    expect(cancel).toHaveFocus();
    fireEvent.click(cancel);
    expect(
      screen.queryByRole('dialog', { name: 'Delete Layer 1?' }),
    ).toBeNull();
    expect(layers()).toHaveLength(1);
    expect(inspector().querySelector('.bound-note')).toBeNull();
    fireEvent.click(sign('Layer 1')!);
    fireEvent.click(
      within(modal('Layer 1')!).getByRole('button', {
        name: 'Go to setting: Q (Computer keyboard)',
      }),
    );
    expect(opened).toHaveLength(1);
    expect(modal('Layer 1')).toBeNull();
    const [binding] = bindings();
    fireEvent.click(actions());
    fireEvent.click(within(question()).getByRole('button', { name: 'Delete' }));
    expect(layers()).toHaveLength(0);
    expect(bindings()).toEqual([]);
    act(() => {
      store.undo();
    });
    expect(layers()).toHaveLength(1);
    expect(bindings()).toEqual([binding]);
    fireEvent.click(sign('Layer 1')!);
    fireEvent.click(
      within(modal('Layer 1')!).getByRole('button', {
        name: 'Remove binding: Q (Computer keyboard) to Layer 1 › Visible',
      }),
    );
    expect(bindings()).toEqual([]);
    expect(modal('Layer 1')).toBeNull();
    expect(sign('Layer 1')).toBeNull();
    fireEvent.click(actions());
    expect(layers()).toHaveLength(1);
    fireEvent.click(
      groupAction(inspector(), 'Layer actions', 'Confirm delete'),
    );
    expect(layers()).toHaveLength(0);
  });
});

describe('binding texts', () => {
  const project = newProject();
  const specs = allTargets(project);
  const spec = (key: string) =>
    specs.find((entry) => targetKey(entry.target).endsWith(key))!;

  it('names targets, gone ones too, and values as their fields show them', () => {
    expect(targetText(project, spec('/opacity').target)).toBe(
      'Layer 1 › Opacity (%)',
    );
    expect(targetText(project, { kind: 'visibility', layer: id(99) })).toBe(
      'Missing target',
    );
    expect(valueText(spec('/opacity'), 0.426)).toBe('42.6%');
    expect(valueText(spec('/angle'), 90.04)).toBe('90');
    expect(valueText(spec('/visible'), 1)).toBe('Shown');
    expect(valueText(spec('/visible'), 0)).toBe('Hidden');
    expect(valueText(spec('/visible'), 0.5)).toBe('Shown');
  });

  it('sums a binding up in one line', () => {
    const binding = newBinding({
      id: id(90) as BindingId,
      controller: id(98) as ControllerId,
      control: { type: 'button', index: 0 },
      spec: spec('/visible'),
    });
    expect(bindingText(project, binding)).toBe(
      'A (Missing controller) · Toggle',
    );
    expect(bindingText(project, binding, false)).toBe(
      'Button 1 (Missing controller) · Toggle',
    );
    const stick = newBinding({
      id: id(91) as BindingId,
      controller: id(98) as ControllerId,
      control: { type: 'axis', index: 0 },
      spec: spec('/opacity'),
    });
    expect(bindingText(project, stick)).toBe(
      'Left stick horizontal (Missing controller) · Rate',
    );
    expect(summaryRest(project, { ...stick, mode: 'deflection' })).toBe(
      '(Missing controller) · Deflection',
    );
  });
});

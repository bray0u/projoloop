import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import { addReaction, newReaction } from '../../../domain/audio-edits';
import { addBinding } from '../../../domain/binding-edits';
import { KEYBOARD, layerTargets, newBinding } from '../../../domain/bindings';
import type { BindingId } from '../../../domain/definitions/controls';
import { addLayer } from '../../../domain/edits';
import { createNewProject } from '../../../domain/new-project';
import { onAirGuard } from '../../../domain/on-air';
import type { LayerId, Source, SourceId } from '../../../domain/project';
import { createProjectStore } from '../../../domain/project-store';
import { applyShaderCode } from '../../../domain/shader-edits';
import { newGeneratedSource } from '../../../domain/sources';
import { sequentialIds } from '../../../domain/test-ids';
import { projectShaders } from '../../app/project-shaders';
import { createShaderGuard } from '../../shader-guard';
import { ShaderGuardProvider } from '../shader-guard-room';
import { shaderDrafts } from './ShaderSettings';
import { fixedNames } from './ShaderVariables';
import { SourceSettings } from './SourceSettings';

const sourceId = '00000000-0000-4000-8000-000000000700' as SourceId;
const layerId = '00000000-0000-4000-8000-000000000800' as LayerId;

const HEAD = [
  '#define COUNT 8',
  'const float rings = 28.0;',
  'const vec3 light = vec3(0.5, 0.25, 1.0);',
  'const int steps = 4;',
];
const BODY =
  'void mainImage(out vec4 c, in vec2 p) { c = vec4(light, rings); }';
const CODE = [...HEAD, BODY].join('\n');
const WITHOUT_RINGS = [HEAD[0], HEAD[2], HEAD[3], BODY].join('\n');

beforeEach(() => {
  vi.useFakeTimers();
  shaderDrafts.setState({}, true);
});

afterEach(() => {
  vi.useRealTimers();
});

const refusesCount = (fragment: string): string | undefined =>
  /uniform \w+ COUNT/.test(fragment)
    ? "ERROR: 0:1: 'COUNT' : array size must be constant"
    : undefined;

function tab(code = CODE, report = refusesCount) {
  const ids = sequentialIds();
  const project = createNewProject(ids);
  const store = createProjectStore(project);
  store.commit(
    addLayer(
      project.scenes[0]!.id,
      layerId,
      newGeneratedSource('generated.shader', sourceId),
    ),
  );
  store.commit(applyShaderCode(sourceId, code));
  const source = (state: ReturnType<typeof store.getState>) =>
    state.project.scenes[0]!.layers.at(-1)!.source;
  const asked: string[][] = [];
  const guard = createShaderGuard(
    {
      checkShaders: (fragments) => {
        asked.push(fragments);
        return Promise.resolve(fragments.map(report));
      },
    },
    {
      shadersTrying: () => Promise.resolve(false),
      saveShadersTrying: () => Promise.resolve(),
    },
    projectShaders(createStore(() => ({ project: { store } }))),
  );
  function Tab() {
    const shown: Source = useStore(store, source);
    return <SourceSettings source={shown} store={store} />;
  }
  render(
    <ShaderGuardProvider value={guard}>
      <Tab />
    </ShaderGuardProvider>,
  );
  const variables = () => {
    const held = source(store.getState());
    if (held.definitionId !== 'generated.shader') throw new Error('No shader.');
    return held.parameters.variables;
  };
  return { store, ids, asked, variables };
}

async function settle(ms = 400): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

const tick = (name: string) =>
  screen.queryByRole<HTMLInputElement>('checkbox', { name });
const field = (name: string) =>
  screen.queryByRole<HTMLInputElement>('textbox', { name });
const list = () => screen.queryByRole('group', { name: 'Variables' });

function typeIn(name: string, value: string): void {
  const input = field(name)!;
  fireEvent.change(input, { target: { value } });
  fireEvent.keyDown(input, { key: 'Enter' });
}

async function typeCode(code: string): Promise<void> {
  fireEvent.change(screen.getByRole('textbox', { name: 'Code' }), {
    target: { value: code },
  });
  await settle();
}

describe('the variables of a Custom shader in its Source tab', () => {
  it('shows no list for code without a named value', async () => {
    tab(BODY.replace('light, rings', '1.0'));
    await settle();
    expect(list()).toBeNull();
    expect(screen.queryByText('Variables')).toBeNull();
  });

  it('lists each one with its kind and written value, none ticked', async () => {
    tab();
    await settle();
    expect(list()!.textContent).toBe(
      [
        'NameKindValueMinMaxMouse',
        'COUNTThe code needs a fixed value here',
        'ringsNumber28',
        'lightColor',
        'stepsNumber4',
      ].join(''),
    );
    expect(tick('COUNT')).toBeNull();
    expect(tick('rings')!.checked).toBe(false);
    expect(field('rings')).toBeNull();
    expect(screen.getAllByText('Variables')).toHaveLength(1);
  });

  it('asks the compiler for all at once, then one by one after a refusal', async () => {
    const { asked } = tab();
    await settle();
    const inputs = asked.map((fragments) =>
      [...fragments[0]!.matchAll(/uniform \w+ (COUNT|rings|light|steps);/g)]
        .map((match) => match[1])
        .join(' '),
    );
    expect(inputs).toEqual([
      '',
      'COUNT rings light steps',
      'COUNT',
      'rings',
      'light',
      'steps',
    ]);
  });

  it('asks once when the compiler takes them all, and not at all without names', async () => {
    const { asked } = tab(CODE, () => undefined);
    await settle();
    expect(asked).toHaveLength(2);
    expect(tick('COUNT')).not.toBeNull();
    const none: string[][] = [];
    const check = (fragments: string[]) => {
      none.push(fragments);
      return Promise.resolve(fragments.map(() => undefined));
    };
    expect([...(await fixedNames(CODE, [], check))]).toEqual([]);
    expect(none).toEqual([]);
  });

  it('counts code this version cannot read as refused', async () => {
    const check = () => Promise.resolve([]);
    expect([...(await fixedNames('float x;', ['x'], check))]).toEqual(['x']);
  });

  it('turns a ticked number into a setting with 0 to twice its value', async () => {
    const { variables, asked } = tab();
    await settle();
    fireEvent.click(tick('rings')!);
    await settle();
    expect(variables()).toEqual([
      {
        kind: 'number',
        name: 'rings',
        value: 28,
        written: 28,
        min: 0,
        max: 56,
        whole: false,
        follows: 'none',
      },
    ]);
    expect(screen.getAllByText('Variables')).toHaveLength(2);
    expect(field('rings')!.value).toBe('28');
    expect(field('rings Min')!.value).toBe('0');
    expect(field('rings Max')!.value).toBe('56');
    expect(asked.at(-1)![0]).toMatch(/uniform float rings;/);
    typeIn('rings', '40');
    expect(variables()[0]).toMatchObject({ value: 40, written: 28 });
  });

  it('keeps a whole number whole', async () => {
    const { variables } = tab();
    await settle();
    fireEvent.click(tick('steps')!);
    expect(variables()[0]).toMatchObject({ whole: true, min: 0, max: 8 });
    typeIn('steps', '5.4');
    expect(variables()[0]).toMatchObject({ value: 5 });
  });

  it('turns a ticked color into a color setting that keeps its alpha', async () => {
    const { variables } = tab();
    await settle();
    fireEvent.click(tick('light')!);
    expect(variables()).toEqual([
      {
        kind: 'color',
        name: 'light',
        value: [0.5, 0.25, 1, 1],
        written: [0.5, 0.25, 1, 1],
      },
    ]);
    expect(field('light Min')).toBeNull();
    typeIn('light', '#FF0000');
    expect(variables()[0]!.value).toEqual([1, 0, 0, 1]);
  });

  it('takes typed ends, and refuses one that leaves the value outside', async () => {
    const { variables } = tab();
    await settle();
    fireEvent.click(tick('rings')!);
    typeIn('rings Max', '100');
    typeIn('rings Min', '-4');
    expect(variables()[0]).toMatchObject({ min: -4, max: 100 });
    typeIn('rings Max', '10');
    expect(variables()[0]).toMatchObject({ max: 100 });
    expect(
      screen.getAllByRole('alert').map((alert) => alert.textContent),
    ).toEqual(['rings: its value is outside Min and Max.']);
    typeIn('rings Max', 'many');
    expect(screen.getByRole('alert').textContent).toBe('Type a number');
    typeIn('rings Max', '60');
    expect(variables()[0]).toMatchObject({ max: 60 });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('unticks back to the code’s value, the other settings kept', async () => {
    const { variables } = tab();
    await settle();
    fireEvent.click(tick('rings')!);
    fireEvent.click(tick('steps')!);
    fireEvent.click(tick('rings')!);
    expect(variables().map(({ name }) => name)).toEqual(['steps']);
    expect(field('rings')).toBeNull();
    expect(field('steps')).not.toBeNull();
  });

  it('says why a tick is refused On Air', async () => {
    const { store, variables } = tab();
    await settle();
    store.setGuard(onAirGuard({ editing: 'locked', liveEdit: [] }));
    fireEvent.click(tick('rings')!);
    expect(variables()).toEqual([]);
    expect(screen.getByRole('alert').textContent).not.toBe('');
  });

  it('locks the list while a draft is open, showing what Apply would keep', async () => {
    const { asked } = tab();
    await settle();
    fireEvent.click(tick('rings')!);
    fireEvent.click(tick('steps')!);
    await settle();
    const before = asked.length;
    await typeCode(WITHOUT_RINGS);
    expect(tick('rings')).toBeNull();
    expect(tick('steps')!.checked).toBe(true);
    expect(tick('steps')!.disabled).toBe(true);
    expect(field('steps Max')).toBeNull();
    expect(list()!.textContent).toContain('stepsNumber408');
    expect(
      screen.getByText('Apply or cancel the code to change the list'),
    ).toBeInTheDocument();
    expect(asked).toHaveLength(before + 1);
    expect(asked.at(-1)![0]).toMatch(/uniform int steps;/);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await settle();
    expect(tick('steps')!.disabled).toBe(false);
    expect(
      screen.queryByText('Apply or cancel the code to change the list'),
    ).toBeNull();
  });

  it('applies at one click when the variable that goes drives nothing', async () => {
    const { variables } = tab();
    await settle();
    fireEvent.click(tick('rings')!);
    await typeCode(WITHOUT_RINGS);
    expect(screen.queryByText(/No longer in the code/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(variables()).toEqual([]);
  });

  it('says what Apply takes along and waits for a second click', async () => {
    const { store, ids, variables } = tab();
    await settle();
    fireEvent.click(tick('rings')!);
    const target = { owner: sourceId, key: 'var:rings' };
    expect(
      store.commit(
        addReaction(layerId, newReaction(ids() as never, target, null)),
      ).ok,
    ).toBe(true);
    await typeCode(WITHOUT_RINGS);
    expect(
      screen.getByText(
        'No longer in the code: rings. Also removes 1 reaction. Undo brings all of it back.',
      ),
    ).toBeInTheDocument();
    const apply = screen.getByRole('button', { name: /Apply/ });
    fireEvent.click(apply);
    expect(variables()).toHaveLength(1);
    fireEvent.click(apply);
    expect(variables()).toEqual([]);
    const layer = () => store.getState().project.scenes[0]!.layers.at(-1)!;
    expect(layer().reactions).toEqual([]);
    store.undo();
    expect(layer().reactions).toHaveLength(1);
    expect(variables()).toHaveLength(1);
  });

  it('rounds a typed end of a whole number, not of another', async () => {
    const { variables } = tab();
    await settle();
    fireEvent.click(tick('steps')!);
    fireEvent.click(tick('rings')!);
    typeIn('steps Max', '9.6');
    typeIn('rings Max', '60.5');
    expect(
      variables().map(({ name, ...rest }) => [name, 'max' in rest && rest.max]),
    ).toEqual([
      ['steps', 10],
      ['rings', 60.5],
    ]);
  });

  it('counts a single bind that goes with a variable', async () => {
    const { store, ids } = tab();
    await settle();
    fireEvent.click(tick('rings')!);
    const layer = store.getState().project.scenes[0]!.layers.at(-1)!;
    const spec = layerTargets(layer).find(
      ({ target }) => target.kind === 'setting' && target.key === 'var:rings',
    )!;
    expect(
      store.commit(
        addBinding(
          newBinding({
            id: ids() as BindingId,
            controller: KEYBOARD,
            control: { type: 'key', code: 'KeyR' },
            spec,
          }),
        ),
      ).ok,
    ).toBe(true);
    await typeCode(WITHOUT_RINGS);
    expect(
      screen.getByText(
        'No longer in the code: rings. Also removes 1 binding. Undo brings all of it back.',
      ),
    ).toBeInTheDocument();
  });

  it('does not try the variables of saved code that fails', async () => {
    const { asked } = tab(CODE, () => "ERROR: 0:5: 'x' : no");
    await settle();
    expect(asked).toHaveLength(1);
    expect(tick('COUNT')).not.toBeNull();
  });
});

describe('a variable that follows the mouse', () => {
  const follows = (name: string) =>
    screen.queryByRole('combobox', { name: `${name} follows` });
  const choose = (name: string, line: string) => {
    fireEvent.click(follows(name)!);
    fireEvent.click(
      within(screen.getByRole('listbox')).getByRole('option', { name: line }),
    );
  };

  it('is offered on a ticked number only', async () => {
    tab();
    await settle();
    expect(follows('rings')).toBeNull();
    fireEvent.click(tick('rings')!);
    fireEvent.click(tick('light')!);
    await settle();
    expect(follows('rings')).not.toBeNull();
    expect(follows('light')).toBeNull();
    expect(within(list()!).getByText('Mouse')).toBeInTheDocument();
  });

  it('saves Mouse X or Mouse Y on the variable, shows the Mouse settings, and goes back to None', async () => {
    const { variables } = tab();
    await settle();
    fireEvent.click(tick('rings')!);
    fireEvent.click(tick('steps')!);
    await settle();
    expect(screen.queryByLabelText('Mouse down')).toBeNull();
    choose('rings', 'Y');
    expect(variables()[0]).toMatchObject({ name: 'rings', follows: 'mouseY' });
    expect(variables()[1]).toMatchObject({ name: 'steps', follows: 'none' });
    expect(screen.getByLabelText('Mouse down')).toBeInTheDocument();
    choose('rings', 'X');
    expect(variables()[0]).toMatchObject({ follows: 'mouseX' });
    choose('rings', 'None');
    expect(variables()[0]).toMatchObject({ follows: 'none' });
    expect(screen.queryByLabelText('Mouse down')).toBeNull();
  });

  it('is locked with the list while a draft is open', async () => {
    tab();
    await settle();
    fireEvent.click(tick('rings')!);
    await settle();
    await typeCode(`${CODE}\n// more`);
    expect(follows('rings')).toBeDisabled();
  });
});

describe('Apply on code that stops reading the mouse', () => {
  const READS = CODE.replace(
    'void mainImage',
    'vec4 m() { return iMouse; }\nvoid mainImage',
  );

  it('says the mouse goes with what drives it, and waits for a second click', async () => {
    const { store, ids } = tab(READS);
    await settle();
    const target = { owner: sourceId, key: 'mouseX' };
    expect(
      store.commit(
        addReaction(layerId, newReaction(ids() as never, target, null)),
      ).ok,
    ).toBe(true);
    await typeCode(CODE);
    expect(
      screen.getByText(
        'No longer in the code: Mouse. Also removes 1 reaction. Undo brings all of it back.',
      ),
    ).toBeInTheDocument();
    const layer = () => store.getState().project.scenes[0]!.layers.at(-1)!;
    const apply = screen.getByRole('button', { name: /Apply/ });
    fireEvent.click(apply);
    expect(layer().reactions).toHaveLength(1);
    fireEvent.click(apply);
    expect(layer().reactions).toEqual([]);
  });

  it('applies at one click when nothing drives the mouse, or the new code still reads it', async () => {
    const { store, ids } = tab(READS);
    await settle();
    await typeCode(CODE);
    expect(screen.queryByText(/No longer in the code/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Cancel/ }));
    const target = { owner: sourceId, key: 'mouseX' };
    store.commit(
      addReaction(layerId, newReaction(ids() as never, target, null)),
    );
    await typeCode(`${READS}\n// more`);
    expect(screen.queryByText(/No longer in the code/)).toBeNull();
  });
});

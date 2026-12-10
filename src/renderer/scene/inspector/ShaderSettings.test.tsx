import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import {
  channelFor,
  NO_CHANNEL,
  noChannels,
  SHADER_PREVIEW_SOURCE_ID,
  STARTER_SHADER,
} from '../../../domain/definitions/shader';
import { BUFFER_STARTER } from '../../../domain/shader-box-edits';
import { applyShaderCode } from '../../../domain/shader-edits';
import { addLayer } from '../../../domain/edits';
import { addEffect, setEffectSecond } from '../../../domain/effect-edits';
import { createNewProject } from '../../../domain/new-project';
import { onAirGuard } from '../../../domain/on-air';
import type {
  EffectId,
  LayerId,
  Source,
  SourceId,
} from '../../../domain/project';
import { createProjectStore } from '../../../domain/project-store';
import { newGeneratedSource } from '../../../domain/sources';
import { sequentialIds } from '../../../domain/test-ids';
import { trialProject } from '../../../domain/trial';
import type { Trial } from '../../app/session-store';
import { projectShaders } from '../../app/project-shaders';
import { createShaderGuard } from '../../shader-guard';
import { ShaderGuardProvider } from '../shader-guard-room';
import { TrialPreviewProvider, type TrialPreviewRoom } from '../trial-preview';
import { shaderDrafts } from './ShaderSettings';
import { SourceSettings } from './SourceSettings';

const sourceId = '00000000-0000-4000-8000-000000000700' as SourceId;

const RED =
  'void mainImage(out vec4 c, in vec2 p) { c = vec4(1.0, 0.0, 0.0, 1.0); }';
const WRONG = 'void mainImage(out vec4 c, in vec2 p) {\n  c = wav;\n}';
const REPORT = "ERROR: 0:2: 'wav' : undeclared identifier";

beforeEach(() => {
  vi.useFakeTimers();
  shaderDrafts.setState({}, true);
});

afterEach(() => {
  vi.useRealTimers();
});

interface TabOptions {
  found?: boolean;
  slow?: boolean;
  bare?: boolean;
  report?: (fragment: string) => string | undefined;
}

function tab({
  found = false,
  slow = false,
  bare = false,
  report = (fragment) => (fragment.includes('= wav;') ? REPORT : undefined),
}: TabOptions = {}) {
  const project = createNewProject(sequentialIds());
  const store = createProjectStore(project);
  store.commit(
    addLayer(
      project.scenes[0]!.id,
      '00000000-0000-4000-8000-000000000800' as LayerId,
      newGeneratedSource('generated.shader', sourceId),
    ),
  );
  const source = (state: ReturnType<typeof store.getState>) =>
    state.project.scenes[0]!.layers.find(
      (layer) => layer.source.id === sourceId,
    )!.source;
  const trials: (Trial | undefined)[] = [];
  const asked: string[][] = [];
  const answers: (() => void)[] = [];
  const guard = createShaderGuard(
    {
      checkShaders: (fragments) => {
        asked.push(fragments);
        const logs = fragments.map(report);
        if (!slow) return Promise.resolve(logs);
        return new Promise((resolve) => {
          answers.push(() => {
            resolve(logs);
          });
        });
      },
    },
    {
      shadersTrying: () => Promise.resolve(found),
      saveShadersTrying: () => Promise.resolve(),
    },
    projectShaders(createStore(() => ({ project: { store } }))),
  );
  const room: TrialPreviewRoom = {
    client: {} as TrialPreviewRoom['client'],
    session: { setTrial: (trial) => trials.push(trial) },
    extent: { width: 16, height: 9 },
  };
  function Tab() {
    const shown: Source = useStore(store, source);
    return <SourceSettings source={shown} store={store} />;
  }
  const view = render(
    bare ? (
      <Tab />
    ) : (
      <ShaderGuardProvider value={guard}>
        <TrialPreviewProvider value={room}>
          <Tab />
        </TrialPreviewProvider>
      </ShaderGuardProvider>
    ),
  );
  const saved = () => {
    const held = source(store.getState());
    if (held.definitionId !== 'generated.shader') throw new Error('No shader.');
    return held.parameters;
  };
  return { store, saved, trials, asked, answers, view };
}

const box = () =>
  screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Code' });
const button = (name: string) => screen.queryByRole('button', { name });

async function settle(ms = 400): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

async function type(code: string): Promise<void> {
  fireEvent.change(box(), { target: { value: code } });
  await settle();
}

describe('a Custom shader layer’s Source tab', () => {
  it('shows the saved code with its form, and neither Cancel nor Apply', async () => {
    const { asked, trials } = tab();
    await settle(0);
    expect(box().value).toBe(STARTER_SHADER);
    expect(screen.getByText('Shadertoy style')).toBeInTheDocument();
    expect(asked).toHaveLength(1);
    expect(button('Apply')).toBeNull();
    expect(button('Cancel')).toBeNull();
    expect(trials).toEqual([]);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(
      screen.queryByText('This code does not run on this computer'),
    ).toBeNull();
  });

  it('works without a preview room or a guard: nothing compiles, the code counts as valid', async () => {
    const { saved } = tab({ bare: true });
    await type(RED);
    expect(button('Apply')).not.toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(button('Apply')!);
    expect(saved().code).toBe(RED);
  });

  it('shows an emptied box as empty, not as the saved code', async () => {
    tab();
    await type('');
    expect(box().value).toBe('');
    expect(button('Cancel')).not.toBeNull();
  });

  it('keeps the newest code’s answer when an older one comes late', async () => {
    const { answers } = tab({ slow: true });
    await settle(0);
    answers.shift()!();
    await type(WRONG);
    await type(RED);
    expect(answers).toHaveLength(2);
    answers[1]!();
    await settle(0);
    expect(button('Apply')).not.toHaveAttribute('aria-disabled', 'true');
    answers[0]!();
    await settle(0);
    expect(button('Apply')).not.toHaveAttribute('aria-disabled', 'true');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('names line 1, and shows a report without a line as it is', async () => {
    const reports: Record<string, string> = {
      one: "ERROR: 0:1: 'x' : first line",
      loose: 'The program did not link.',
    };
    tab({
      report: (fragment) =>
        Object.entries(reports).find(([mark]) =>
          fragment.includes(`// ${mark}`),
        )?.[1],
    });
    await type(`${RED} // one`);
    expect(screen.getByRole('alert').textContent).toBe(
      'Line 1: “x”: first line',
    );
    await type(`${RED} // loose`);
    expect(screen.getByRole('alert').textContent).toBe(
      'The program did not link.',
    );
  });

  it('compiles at once after Cancel, and waits for the pause again after Apply', async () => {
    const { asked } = tab();
    await type(RED);
    fireEvent.click(button('Cancel')!);
    const before = asked.length;
    await settle(0);
    expect(asked).toHaveLength(before + 1);
    await type(RED);
    fireEvent.click(button('Apply')!);
    await settle(0);
    const applied = asked.length;
    fireEvent.change(box(), { target: { value: WRONG } });
    await settle(399);
    expect(asked).toHaveLength(applied);
    await settle(1);
    expect(asked).toHaveLength(applied + 1);
  });

  it('sets Speed, Detail and Restart when shown', () => {
    const { saved } = tab();
    fireEvent.click(screen.getByRole('button', { name: 'Half' }));
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Restart when shown' }),
    );
    expect(saved()).toMatchObject({ detail: 'half', restartWhenShown: true });
    expect(screen.getAllByLabelText('Speed (%)').length).toBeGreaterThan(0);
  });

  it('compiles typed code after a pause only, and shows a valid draft in the preview alone', async () => {
    const { asked, trials, saved, store } = tab();
    await settle(0);
    fireEvent.change(box(), { target: { value: RED } });
    await settle(399);
    expect(asked).toHaveLength(1);
    expect(trials).toEqual([]);
    await settle(1);
    expect(asked).toHaveLength(2);
    expect(screen.getByText('Draft shown in the preview')).toBeInTheDocument();
    expect(saved().code).toBe(STARTER_SHADER);
    const { project } = store.getState();
    const tried = trialProject(project, trials.at(-1)!.edit!);
    const drawn = tried.scenes[0]!.layers.at(-1)!.source;
    expect(drawn.id).toBe(SHADER_PREVIEW_SOURCE_ID);
    expect(drawn.parameters).toMatchObject({ code: RED });
    expect(trials.at(-1)).toMatchObject({ modal: false });
  });

  it('keeps the last valid draft in the preview while the code is typed or wrong', async () => {
    const { trials, store } = tab();
    expect(box()).not.toHaveAttribute('data-uncommitted');
    await type(RED);
    expect(box()).toHaveAttribute('data-uncommitted');
    const shown = trials.length;
    fireEvent.change(box(), { target: { value: WRONG } });
    await settle(100);
    expect(trials).toHaveLength(shown);
    await settle(300);
    expect(screen.getByRole('alert')).toHaveTextContent('Line 2');
    expect(screen.queryByText('Draft shown in the preview')).toBeNull();
    expect(trials).toHaveLength(shown);
    const drawn = trialProject(
      store.getState().project,
      trials.at(-1)!.edit!,
    ).scenes[0]!.layers.at(-1)!.source;
    expect(drawn.parameters).toMatchObject({ code: RED });
  });

  it('compiles pasted code at once', async () => {
    const { asked } = tab();
    await settle(0);
    fireEvent.paste(box());
    fireEvent.change(box(), { target: { value: RED } });
    await settle(0);
    expect(asked).toHaveLength(2);
  });

  it('names the compiler’s errors by line, marks the lines, and keeps Apply off', async () => {
    const { trials, saved, view } = tab();
    await type(WRONG);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Line 2: “wav”: undeclared identifier',
    );
    expect(screen.getByText('Shadertoy style · 1 error')).toBeInTheDocument();
    expect(
      [...view.container.querySelectorAll('.code-nums .bad')].map(
        (line) => line.textContent,
      ),
    ).toEqual(['2']);
    expect(view.container.querySelectorAll('.code-marks .bad')).toHaveLength(1);
    expect(trials).toEqual([]);
    expect(button('Apply')).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(button('Apply')!);
    expect(saved().code).toBe(STARTER_SHADER);
  });

  it('says what the code needs that is not supported, without asking the compiler', async () => {
    const { asked } = tab();
    await settle(0);
    await type(
      'void mainImage(out vec4 c, in vec2 p) {\n  c = texture(iChannel0, p);\n}',
    );
    expect(asked).toHaveLength(1);
    expect(
      screen.getByText('Shadertoy style · cannot run yet'),
    ).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Line 2: iChannel0');
    await type('float x;');
    expect(screen.getByText('Form not found')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('No mainImage');
  });

  it('applies a valid draft as one Undo step, then shows no buttons', async () => {
    const { saved, store, trials } = tab();
    const before = store.getState().undoStack.length;
    await type(RED);
    fireEvent.click(button('Apply')!);
    expect(saved().code).toBe(RED);
    expect(store.getState().undoStack.length).toBe(before + 1);
    expect(button('Apply')).toBeNull();
    expect(trials.at(-1)).toBeUndefined();
    expect(shaderDrafts.getState()).toEqual({});
    act(() => {
      store.undo();
    });
    expect(saved().code).toBe(STARTER_SHADER);
    expect(box().value).toBe(STARTER_SHADER);
  });

  it('returns to the saved code on Cancel', async () => {
    const { saved, trials } = tab();
    await type(RED);
    fireEvent.click(button('Cancel')!);
    expect(box().value).toBe(STARTER_SHADER);
    expect(saved().code).toBe(STARTER_SHADER);
    expect(trials.at(-1)).toBeUndefined();
    expect(button('Cancel')).toBeNull();
  });

  it('keeps an unapplied draft while another layer is shown', async () => {
    const first = tab();
    await type(RED);
    first.view.unmount();
    expect(first.trials.at(-1)).toBeUndefined();
    tab();
    await settle(0);
    expect(box().value).toBe(RED);
    expect(button('Apply')).not.toBeNull();
  });

  it('keeps the draft and says why when the project refuses the change', async () => {
    const { store, saved } = tab();
    await type(RED);
    act(() => {
      store.setGuard(onAirGuard({ editing: 'locked', liveEdit: [] }));
    });
    fireEvent.click(button('Apply')!);
    expect(saved().code).toBe(STARTER_SHADER);
    expect(box().value).toBe(RED);
    expect(screen.getByRole('alert')).toHaveTextContent('Off Air only');
  });

  it('says that saved code does not run on this computer', async () => {
    const { store } = tab();
    const { setShaderParameter } = await import('../../../domain/edits');
    act(() => {
      store.commit(setShaderParameter(sourceId, 'code', WRONG));
    });
    await settle();
    expect(
      screen.getByText('This code does not run on this computer'),
    ).toBeInTheDocument();
    expect(button('Apply')).toBeNull();
  });

  it('opens a code file as the draft, line ends made plain', async () => {
    const { asked } = tab();
    await settle(0);
    const input = screen.getByLabelText<HTMLInputElement>('Open file…', {
      selector: 'input',
    });
    const file = new File([RED.replace('{ c', '{\r\n c')], 'red.frag');
    fireEvent.change(input, { target: { files: [file] } });
    await settle(0);
    await settle(0);
    expect(box().value).toBe(RED.replace('{ c', '{\n c'));
    expect(button('Apply')).not.toBeNull();
    expect(asked).toHaveLength(2);
  });

  it('empties the file field after a choice, so the same file opens again', async () => {
    tab();
    await settle(0);
    const input = screen.getByLabelText<HTMLInputElement>('Open file…', {
      selector: 'input',
    });
    const value = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!;
    const set = vi.fn();
    Object.defineProperty(input, 'value', {
      configurable: true,
      get() {
        return value.get!.call(this) as string;
      },
      set(next: string) {
        set(next);
        value.set!.call(this, next);
      },
    });
    fireEvent.change(input, {
      target: { files: [new File([RED], 'red.frag')] },
    });
    expect(set).toHaveBeenCalledWith('');
    await settle(0);
    await settle(0);
  });

  it('opens the file window from its button, and takes a file of exactly the limit', async () => {
    tab();
    await settle(0);
    const input = screen.getByLabelText<HTMLInputElement>('Open file…', {
      selector: 'input',
    });
    const clicked = vi.spyOn(input, 'click');
    fireEvent.click(button('Open file…')!);
    expect(clicked).toHaveBeenCalledOnce();
    const longest = `${RED}${' '.repeat(100_000 - RED.length)}`;
    fireEvent.change(input, {
      target: { files: [new File([longest], 'long.glsl')] },
    });
    await settle(0);
    await settle(0);
    expect(box().value).toHaveLength(100_000);
    expect(screen.queryByText(/too long/)).toBeNull();
  });

  it('refuses a file over the code limit', async () => {
    tab();
    await settle(0);
    const input = screen.getByLabelText<HTMLInputElement>('Open file…', {
      selector: 'input',
    });
    const file = new File(['x'.repeat(100_001)], 'long.glsl');
    fireEvent.change(input, { target: { files: [file] } });
    await settle(0);
    expect(screen.getByRole('alert')).toHaveTextContent('too long');
    expect(box().value).toBe(STARTER_SHADER);
  });

  it('shows held code without running it, until Run again', async () => {
    const { asked, trials } = tab({ found: true });
    await settle(0);
    expect(screen.getByText('Held off after a graphics failure')).toBeVisible();
    expect(box()).toHaveAttribute('readonly');
    expect(box().value).toBe(STARTER_SHADER);
    expect(asked).toEqual([]);
    expect(button('Open file…')).toBeNull();
    fireEvent.click(button('Run again')!);
    await settle(0);
    expect(screen.queryByText('Held off after a graphics failure')).toBeNull();
    expect(box()).not.toHaveAttribute('readonly');
    expect(asked).toHaveLength(1);
    expect(trials).toEqual([]);
  });
});

const READS = `void mainImage(out vec4 c, in vec2 p) {
  c = texture(iChannel0, p / iResolution.xy);
}`;
const WRONG_BUFFER = `void mainImage(out vec4 c, in vec2 p) {
  c = wav;
}`;

const pressed = () =>
  within(screen.getByRole('group', { name: 'Code boxes' }))
    .getAllByRole('button')
    .map((one) => [one.textContent, one.getAttribute('aria-pressed')]);

function choose(list: string, line: string): void {
  fireEvent.click(screen.getByRole('combobox', { name: list }));
  fireEvent.click(
    within(screen.getByRole('listbox')).getByRole('option', { name: line }),
  );
}

describe('the code boxes of a Custom shader', () => {
  it('offers Image and Common with Shadertoy style code, and no box row otherwise', async () => {
    tab();
    await settle(0);
    expect(pressed()).toEqual([
      ['Image', 'true'],
      ['Common', 'false'],
    ]);
    expect(screen.queryByRole('group', { name: 'Channels' })).toBeNull();
    await type('void main() { gl_FragColor = vec4(1.0); }');
    expect(screen.queryByRole('group', { name: 'Code boxes' })).toBeNull();
  });

  it('adds a buffer that runs, shows it, and saves it on Apply', async () => {
    const { asked, saved, trials } = tab();
    await settle(0);
    fireEvent.click(button('Buffer')!);
    await settle(0);
    expect(pressed()).toEqual([
      ['Image', 'false'],
      ['Common', 'false'],
      ['Buffer A', 'true'],
    ]);
    expect(box().value).toBe(BUFFER_STARTER);
    expect(asked.at(-1)).toHaveLength(2);
    expect(trials.at(-1)).toBeDefined();
    expect(saved().buffers).toEqual([]);
    fireEvent.click(button('Apply')!);
    expect(saved().buffers).toEqual([
      { code: BUFFER_STARTER, channels: noChannels() },
    ]);
    expect(button('Apply')).toBeNull();
    expect(pressed()[2]).toEqual(['Buffer A', 'true']);
  });

  it('stops offering a buffer at four', async () => {
    tab();
    await settle(0);
    for (let made = 0; made < 3; made += 1) fireEvent.click(button('Buffer')!);
    expect(button('Buffer')).not.toBeNull();
    fireEvent.click(button('Buffer')!);
    expect(button('Buffer')).toBeNull();
    expect(pressed().at(-1)).toEqual(['Buffer D', 'true']);
  });

  it('removes the last buffer at once while it is as made, in two clicks once written', async () => {
    tab();
    await settle(0);
    fireEvent.click(button('Buffer')!);
    fireEvent.click(button('Buffer')!);
    expect(button('Remove Buffer A')).toBeNull();
    fireEvent.click(button('Remove Buffer B')!);
    expect(pressed()).toHaveLength(3);
    expect(pressed()[0]).toEqual(['Image', 'true']);
    fireEvent.click(button('Buffer A')!);
    await type(`${BUFFER_STARTER}// mine`);
    fireEvent.click(button('Remove Buffer A')!);
    expect(pressed()).toHaveLength(3);
    fireEvent.click(button('Confirm?')!);
    expect(pressed()).toHaveLength(2);
    expect(button('Cancel')).toBeNull();
  });

  it('asks what a read channel reads, and saves the pick with its usual filter and wrap', async () => {
    const { saved, asked } = tab();
    await type(READS);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Line 2: iChannel0 reads nothing: pick a buffer, a noise or a layer',
    );
    expect(button('Apply')).toHaveAttribute('aria-disabled', 'true');
    const before = asked.length;
    expect(
      screen.queryByRole('combobox', { name: 'iChannel0 filter' }),
    ).toBeNull();
    expect(
      screen.queryByRole('combobox', { name: 'iChannel1 reads' }),
    ).toBeNull();
    fireEvent.click(screen.getByRole('combobox', { name: 'iChannel0 reads' }));
    expect(
      within(screen.getByRole('listbox'))
        .getAllByRole('option')
        .map((line) => line.textContent),
    ).toEqual(['None', 'Noise 2D', 'Noise 3D', 'Layer 1']);
    fireEvent.click(screen.getByRole('option', { name: 'Noise 2D' }));
    await settle(0);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(asked).toHaveLength(before + 1);
    expect(asked.at(-1)![0]).toContain('uniform sampler2D iChannel0;');
    expect(
      screen.getByRole('combobox', { name: 'iChannel0 filter' }),
    ).toHaveTextContent('Mipmap');
    choose('iChannel0 wrap', 'Clamp');
    choose('iChannel0 filter', 'Nearest');
    await settle(0);
    fireEvent.click(button('Apply')!);
    expect(saved().channels).toEqual([
      { from: 'noise-2d', filter: 'nearest', wrap: 'clamp' },
      NO_CHANNEL,
      NO_CHANNEL,
      NO_CHANNEL,
    ]);
    choose('iChannel0 reads', 'None');
    expect(
      screen.queryByRole('combobox', { name: 'iChannel0 wrap' }),
    ).toBeNull();
    expect(button('Apply')).toHaveAttribute('aria-disabled', 'true');
  });

  it('offers the scene’s other layers, top first, after a line; a loop is grayed with its path (228)', async () => {
    const { store, saved } = tab();
    const scene = store.getState().project.scenes[0]!;
    const first = scene.layers[0]!.id;
    store.commit(
      addLayer(
        scene.id,
        '00000000-0000-4000-8000-000000000801' as LayerId,
        newGeneratedSource(
          'generated.solid-color',
          '00000000-0000-4000-8000-000000000701' as SourceId,
        ),
      ),
    );
    store.commit(
      addEffect(
        first,
        'mix.crossfade',
        '00000000-0000-4000-8000-000000000901' as EffectId,
      ),
    );
    store.commit(
      setEffectSecond(
        { id: '00000000-0000-4000-8000-000000000901' as EffectId },
        '00000000-0000-4000-8000-000000000800' as LayerId,
      ),
    );
    await type(READS);
    fireEvent.click(screen.getByRole('combobox', { name: 'iChannel0 reads' }));
    const lines = within(screen.getByRole('listbox')).getAllByRole('option');
    expect(lines.map((line) => line.textContent)).toEqual([
      'None',
      'Noise 2D',
      'Noise 3D',
      'Layer 3',
      'Layer 1',
    ]);
    expect(lines[3]?.closest('li')).toHaveClass('select-apart');
    expect(lines[4]).toHaveAttribute('aria-disabled', 'true');
    expect(lines[4]).toHaveAttribute(
      'data-tip',
      'Makes a loop: Layer 2 → Layer 1 → Layer 2',
    );
    fireEvent.click(screen.getByRole('option', { name: 'Layer 3' }));
    await settle(0);
    expect(
      screen.getByRole('combobox', { name: 'iChannel0 filter' }),
    ).toHaveTextContent('Linear');
    fireEvent.click(button('Apply')!);
    expect(saved().channels[0]).toEqual({
      from: '00000000-0000-4000-8000-000000000801',
      filter: 'linear',
      wrap: 'clamp',
    });
  });

  it('gives each ISF image input a row by its name, with the noises and the layers (228)', async () => {
    const { store, saved } = tab();
    await type(
      '/*{"INPUTS":[{"NAME":"inputImage","TYPE":"image"}]}*/\nvoid main() { gl_FragColor = IMG_THIS_PIXEL(inputImage); }',
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'inputImage reads nothing: pick a noise or a layer',
    );
    fireEvent.click(screen.getByRole('combobox', { name: 'inputImage reads' }));
    expect(
      within(screen.getByRole('listbox'))
        .getAllByRole('option')
        .map((line) => line.textContent),
    ).toEqual(['None', 'Noise 2D', 'Noise 3D', 'Layer 1']);
    fireEvent.click(screen.getByRole('option', { name: 'Layer 1' }));
    await settle(0);
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(button('Apply')!);
    expect(saved().channels[0].from).toBe(
      store.getState().project.scenes[0]!.layers[0]!.id,
    );
  });

  it('offers a buffer to read without Mipmap, and drops the read with the buffer', async () => {
    const { saved } = tab();
    await type(READS);
    fireEvent.click(button('Buffer')!);
    fireEvent.click(button('Image')!);
    choose('iChannel0 reads', 'Buffer A');
    fireEvent.click(screen.getByRole('combobox', { name: 'iChannel0 filter' }));
    expect(
      within(screen.getByRole('listbox'))
        .getAllByRole('option')
        .map((line) => line.textContent),
    ).toEqual(['Nearest', 'Linear']);
    fireEvent.click(screen.getByRole('option', { name: 'Nearest' }));
    await settle(0);
    fireEvent.click(button('Apply')!);
    expect(saved().channels[0]).toEqual({
      from: 'buffer-a',
      filter: 'nearest',
      wrap: 'clamp',
    });
    fireEvent.click(button('Buffer A')!);
    fireEvent.click(button('Remove Buffer A')!);
    await settle(0);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'iChannel0 reads nothing',
    );
    expect(
      screen.getByRole('combobox', { name: 'iChannel0 reads' }),
    ).toHaveTextContent('None');
  });

  it('names the box of each error, and marks the lines of the box shown only', async () => {
    const { view } = tab();
    await settle(0);
    fireEvent.click(button('Buffer')!);
    await type(WRONG_BUFFER);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Buffer A, line 2: “wav”: undeclared identifier',
    );
    const marked = () => view.container.querySelectorAll('.code-nums .bad');
    expect(marked()).toHaveLength(1);
    fireEvent.click(button('Image')!);
    expect(marked()).toHaveLength(0);
    expect(box().value).toBe(STARTER_SHADER);
  });

  it('says an error in Common once, with its own line', async () => {
    const report = (fragment: string) =>
      fragment.includes('oops')
        ? "ERROR: 1:1: 'oops' : syntax error"
        : undefined;
    const { view } = tab({ report });
    await settle(0);
    fireEvent.click(button('Buffer')!);
    fireEvent.click(button('Common')!);
    await type('oops');
    expect(
      [...screen.getByRole('alert').querySelectorAll('li')].map(
        (line) => line.textContent,
      ),
    ).toEqual(['Common, line 1: “oops”: syntax error']);
    expect(view.container.querySelectorAll('.code-nums .bad')).toHaveLength(1);
  });

  it('opens a file into the box shown, within the room the other boxes leave', async () => {
    const { saved } = tab();
    await settle(0);
    fireEvent.click(button('Common')!);
    const input = screen.getByLabelText<HTMLInputElement>('Open file…', {
      selector: 'input',
    });
    const open = async (code: string) => {
      fireEvent.change(input, {
        target: { files: [new File([code], 'c.glsl')] },
      });
      await settle(0);
      await settle(0);
    };
    await open('x'.repeat(100_001 - STARTER_SHADER.length));
    expect(screen.getByRole('alert')).toHaveTextContent(
      `too long: ${String(100_000 - STARTER_SHADER.length)} characters at most`,
    );
    expect(box().value).toBe('');
    await open('float one() { return 1.0; }');
    expect(box().value).toBe('float one() { return 1.0; }');
    expect(box()).toHaveAttribute(
      'maxlength',
      String(100_000 - STARTER_SHADER.length),
    );
    fireEvent.click(button('Apply')!);
    expect(saved().common).toBe('float one() { return 1.0; }');
    expect(saved().code).toBe(STARTER_SHADER);
  });

  it('lists the variables of every box, each line with its box once several hold code', async () => {
    const { saved } = tab();
    await type(`const float level = 1.0;
${READS}`);
    const list = () => screen.getByRole('group', { name: 'Variables' });
    expect(
      within(list()).getByRole('checkbox', { name: 'level' }),
    ).toBeVisible();
    fireEvent.click(button('Buffer')!);
    await type(`const float gain = 0.5;
${BUFFER_STARTER}`);
    expect(
      within(list())
        .getAllByRole('checkbox')
        .map(
          (tick) =>
            tick.getAttribute('aria-label') ?? tick.parentElement?.textContent,
        ),
    ).toEqual(['level · Image', 'gain · Buffer A']);
    fireEvent.click(button('Image')!);
    choose('iChannel0 reads', 'Buffer A');
    await settle();
    fireEvent.click(button('Apply')!);
    await settle(0);
    fireEvent.click(
      within(list()).getByRole('checkbox', { name: 'gain · Buffer A' }),
    );
    expect(saved().variables.map(({ name }) => name)).toEqual(['gain']);
  });

  it('keeps the box row once Common or one buffer exists, whatever the main code', async () => {
    tab();
    await type('void main() { gl_FragColor = vec4(1.0); }');
    expect(screen.queryByRole('group', { name: 'Code boxes' })).toBeNull();
    await type(RED);
    fireEvent.click(button('Buffer')!);
    fireEvent.click(button('Image')!);
    await type('void main() { gl_FragColor = vec4(1.0); }');
    expect(pressed()).toHaveLength(3);
    fireEvent.click(button('Buffer A')!);
    fireEvent.click(button('Remove Buffer A')!);
    expect(screen.queryByRole('group', { name: 'Code boxes' })).toBeNull();
    await type(RED);
    fireEvent.click(button('Common')!);
    await type('float one;');
    fireEvent.click(button('Image')!);
    await type('void main() { gl_FragColor = vec4(1.0); }');
    expect(pressed()).toHaveLength(2);
  });

  it('names the box of a problem that has no line', async () => {
    tab();
    await settle(0);
    fireEvent.click(button('Buffer')!);
    await type('float nothing;');
    expect(screen.getByRole('alert')).toHaveTextContent(
      /^Buffer A: No mainImage$/,
    );
  });

  it('shows every box of held code, none to change', async () => {
    const { store } = tab({ found: true });
    act(() => {
      store.commit(
        applyShaderCode(sourceId, {
          code: READS,
          common: '// shared',
          buffers: [{ code: BUFFER_STARTER, channels: noChannels() }],
          channels: [
            channelFor('buffer-a'),
            NO_CHANNEL,
            NO_CHANNEL,
            NO_CHANNEL,
          ],
        }),
      );
    });
    await settle(0);
    expect(pressed().map(([name]) => name)).toEqual([
      'Image',
      'Common',
      'Buffer A',
    ]);
    expect(button('Buffer')).toBeNull();
    expect(button('Remove Buffer A')).toBeNull();
    fireEvent.click(button('Buffer A')!);
    expect(box().value).toBe(BUFFER_STARTER);
    expect(box()).toHaveAttribute('readonly');
  });
});

describe('the Mouse settings of a Custom shader', () => {
  const MOUSE = 'void mainImage(out vec4 c, in vec2 p) { c = iMouse; }';

  it('are not there while the code reads no mouse', async () => {
    tab();
    await settle(0);
    expect(screen.queryByText('Mouse')).toBeNull();
    expect(screen.queryByLabelText('Mouse X (%)')).toBeNull();
    expect(screen.queryByLabelText('Mouse down')).toBeNull();
  });

  it('show once the applied code reads the mouse, with the drag hint', async () => {
    tab();
    await type(MOUSE);
    fireEvent.click(button('Apply')!);
    await settle(0);
    expect(screen.getByText('Mouse')).toBeInTheDocument();
    expect(
      screen.getByText('Drag on preview: move the mouse'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Double-click on preview: back to the saved place'),
    ).toBeInTheDocument();
    expect(screen.getAllByLabelText('Mouse X (%)').length).toBeGreaterThan(0);
    expect(screen.getAllByLabelText('Mouse Y (%)').length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Mouse down')).not.toBeChecked();
  });

  it('save where the mouse rests, in percent, and whether it is down', async () => {
    const { saved, store } = tab();
    await type(MOUSE);
    fireEvent.click(button('Apply')!);
    await settle(0);
    const number = (name: string) =>
      screen
        .getAllByLabelText<HTMLInputElement>(name)
        .find((input) => input.type !== 'range')!;
    fireEvent.change(number('Mouse X (%)'), { target: { value: '25' } });
    fireEvent.blur(number('Mouse X (%)'));
    fireEvent.change(number('Mouse Y (%)'), { target: { value: '80' } });
    fireEvent.blur(number('Mouse Y (%)'));
    fireEvent.click(screen.getByLabelText('Mouse down'));
    expect(saved()).toMatchObject({
      mouseX: 0.25,
      mouseY: 0.8,
      mouseDown: true,
    });
    act(() => {
      store.undo();
    });
    expect(saved().mouseDown).toBe(false);
  });
});

describe('a buffer nothing shown reads (235)', () => {
  const FADES = `const float fade = 0.4;
void mainImage(out vec4 c, in vec2 p) {
  c = vec4(fade);
}`;

  async function shaderReading(from: 'noise-2d' | 'buffer-a') {
    const { store } = tab();
    act(() => {
      store.commit(
        applyShaderCode(sourceId, {
          code: READS,
          common: '',
          buffers: [{ code: FADES, channels: noChannels() }],
          channels: [channelFor(from), NO_CHANNEL, NO_CHANNEL, NO_CHANNEL],
        }),
      );
    });
    await settle(0);
    return { store };
  }

  const fade = () => screen.getByRole('checkbox', { name: 'fade · Buffer A' });
  const boxes = () => screen.getByRole('group', { name: 'Code boxes' });

  it('disables its variables and says why on its tab and on each line', async () => {
    await shaderReading('noise-2d');
    expect(fade()).toBeDisabled();
    expect(fade().closest('label')).toHaveAttribute(
      'data-tip',
      'Not drawn: nothing shown reads Buffer A',
    );
    expect(
      within(boxes()).getByRole('button', { name: 'Buffer A' }),
    ).toHaveAttribute('data-tip', 'Not drawn: nothing shown reads it');
    expect(
      within(boxes()).getByRole('button', { name: 'Image' }),
    ).not.toHaveAttribute('data-tip');
  });

  it('keeps a ticked one with its ends and follow list, all off', async () => {
    const { store } = await shaderReading('buffer-a');
    fireEvent.click(fade());
    expect(
      screen.getByRole('textbox', { name: 'fade Min' }),
    ).toBeInTheDocument();
    act(() => {
      store.commit(
        applyShaderCode(sourceId, {
          code: READS,
          common: '',
          buffers: [{ code: FADES, channels: noChannels() }],
          channels: [
            channelFor('noise-2d'),
            NO_CHANNEL,
            NO_CHANNEL,
            NO_CHANNEL,
          ],
        }),
      );
    });
    await settle(0);
    expect(fade()).toBeChecked();
    expect(fade()).toBeDisabled();
    expect(screen.queryByRole('textbox', { name: 'fade Min' })).toBeNull();
    expect(
      screen.getByRole('combobox', { name: 'fade follows' }),
    ).toBeDisabled();
  });

  it('leaves them alone once the picture reads it', async () => {
    await shaderReading('buffer-a');
    expect(fade()).toBeEnabled();
    expect(fade().closest('label')).not.toHaveAttribute('data-tip');
    expect(
      within(boxes()).getByRole('button', { name: 'Buffer A' }),
    ).not.toHaveAttribute('data-tip');
  });
});

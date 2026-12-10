import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Project, SceneId } from '../../domain/project';
import type { FrameCost, GpuCost } from '../../runtime/frame-cost';
import { newProject } from '../test-kit';
import { CostCapture, MediaLines, sameScope, scopeName } from './CostCapture';
import { CostTotals } from './CostTotals';
import { createCostRuntime, type CaptureScope } from './cost-runtime';

const SHOW: CaptureScope = { kind: 'show' };

function setup() {
  let time = 0;
  let listener: ((cost: FrameCost) => void) | undefined;
  let timer: (() => void) | undefined;
  const cost = createCostRuntime({
    client: {
      measure(next) {
        listener = next;
      },
    },
    now: () => time,
    every(_, run) {
      timer = run;
      return () => {
        timer = undefined;
      };
    },
    frames: () => () => undefined,
  });
  const project = newProject();
  const [scene] = project.scenes;
  if (!scene) throw new Error('a new project has a scene');
  return {
    cost,
    project,
    scene,
    measuring: () => listener !== undefined,
    draw: (ms: number, gpu = true, behind = 0) => {
      listener?.({
        gpu: gpu
          ? {
              draws: [{ owner: { part: 'clear', render: scene.id }, ms }],
              betweenMs: 0.5,
            }
          : 'unavailable',
        prepareMs: 0.25,
        behindMs: behind,
        uploads: [],
        covered: [],
      });
    },
    late: () => {
      listener?.({
        gpu: 'late',
        prepareMs: 0.25,
        behindMs: 0,
        uploads: [],
        covered: [],
      });
    },
    frame: (draws: GpuCost['draws'], covered: FrameCost['covered'] = []) => {
      listener?.({
        gpu: { draws, betweenMs: 0.5 },
        prepareMs: 0.25,
        behindMs: 0,
        uploads: [],
        covered,
      });
    },
    pass: (ms: number) => {
      act(() => {
        time += ms;
        timer?.();
      });
    },
    clock: (ms: number) => {
      time += ms;
    },
  };
}

const press = (name: string) => {
  fireEvent.click(screen.getByRole('button', { name }));
};

async function copy(): Promise<string> {
  await act(async () => {
    press('Copy');
    await Promise.resolve();
  });
  return navigator.clipboard.readText();
}

afterEach(() => {
  vi.useRealTimers();
});

describe('the capture', () => {
  it('starts at once for the duration clicked, from one line', () => {
    const { cost, project } = setup();
    render(
      <CostCapture cost={cost} project={project} scope={SHOW} onAir={false} />,
    );
    const start = screen.getByRole('group', { name: 'Start capture for' });
    expect(
      within(start)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['2 s', '5 s', '10 s']);
    expect(screen.queryByText(/adds load/)).toBeNull();
    press('2 s');
    expect(cost.state.getState().capture).toEqual({
      stage: 'running',
      scope: SHOW,
      seconds: 2,
      quality: 'balanced',
      left: 2,
    });
  });

  it('says what runs and how long is left, and stops on Stop', () => {
    const { cost, project, pass } = setup();
    render(
      <CostCapture cost={cost} project={project} scope={SHOW} onAir={false} />,
    );
    press('5 s');
    expect(screen.getByRole('status').textContent).toBe(
      'Capturing The whole show · 5 s left',
    );
    expect(
      screen.queryByRole('group', { name: 'Start capture for' }),
    ).toBeNull();
    pass(1250);
    expect(screen.getByRole('status').textContent).toBe(
      'Capturing The whole show · 4 s left',
    );
    press('Stop capture');
    expect(cost.state.getState().capture).toEqual({ stage: 'idle' });
    screen.getByRole('group', { name: 'Start capture for' });
  });

  it('shows the list when the capture ends: median, worst, share of a frame', () => {
    const { cost, project, scene, draw, pass } = setup();
    render(
      <CostCapture cost={cost} project={project} scope={SHOW} onAir={false} />,
    );
    press('2 s');
    act(() => {
      draw(1);
      draw(2);
      draw(6);
    });
    pass(2000);
    screen.getByText(
      'Median frame 2.5 ms · worst frame 6.5 ms · frame budget 16.7 ms at 60 fps',
    );
    screen.getByText('Frames drawn: 3');
    const table = screen.getByRole('table', {
      name: 'Median and worst frame over 2 seconds. Budget is the share of one frame; a full bar is 15%.',
    });
    const row = (name: string) =>
      within(within(table).getByRole('row', { name: new RegExp(`^${name}`) }))
        .getAllByRole('cell')
        .map((cell) => cell.textContent);
    const heading = within(table).getByRole('rowheader', { name: scene.name });
    expect(heading.getAttribute('colspan')).toBe('4');
    expect(heading.closest('tr')?.className).toBe('cost-head');
    const line = within(table).getByRole('rowheader', {
      name: 'Start from an empty picture',
    });
    expect(line.getAttribute('colspan')).toBe('1');
    expect(line.closest('tr')?.className).toBe('');
    expect(row('Start from an empty picture')).toEqual([
      '2.0 ms',
      '6.0 ms',
      '12%',
    ]);
    expect(row('Between draws')).toEqual(['0.5 ms', '0.5 ms', '3%']);
    expect(
      screen.getByRole('row', { name: /^Preparing the frame/ }).textContent,
    ).toContain('0.3 ms');
    screen.getByRole('row', {
      name: 'Audio analysis Unavailable on this runtime',
    });
    screen.getByText('Decoding time: Unavailable on this runtime');
    screen.getByText('None playing.');
  });

  it('copies a finished capture as a table, then shows a check for 1.5 s', async () => {
    const { cost, project, scene, draw, pass } = setup();
    render(
      <CostCapture cost={cost} project={project} scope={SHOW} onAir={false} />,
    );
    expect(screen.queryByRole('button', { name: 'Copy' })).toBeNull();
    press('2 s');
    act(() => {
      draw(1);
      draw(2);
    });
    pass(2000);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const copied = await copy();
    expect(copied.split('\n').slice(0, 3)).toEqual([
      'The whole show · 2 s capture · 60 fps · Render quality Balanced',
      'Item\tMedian (ms)\tWorst (ms)\tBudget',
      `${scene.name} · Start from an empty picture\t1.50\t2.00\t9%`,
    ]);
    screen.getByRole('button', { name: 'Copied' });
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    screen.getByRole('button', { name: 'Copy' });
  });

  it('keeps each time unrounded on its cell, for the stress comparison', () => {
    const { cost, project, draw, pass } = setup();
    render(
      <CostCapture cost={cost} project={project} scope={SHOW} onAir={false} />,
    );
    press('2 s');
    act(() => {
      draw(1.234);
      draw(2.345);
      draw(6.789);
    });
    pass(2000);
    const exact = (name: string) =>
      within(screen.getByRole('row', { name: new RegExp(`^${name}`) }))
        .getAllByRole('cell')
        .slice(0, 2)
        .map((cell) => cell.getAttribute('data-ms'));
    expect(exact('Start from an empty picture')).toEqual(['2.345', '6.789']);
    expect(exact('Preparing the frame')).toEqual(['0.25', '0.25']);
    const total = document.querySelector('.cost-total');
    expect(total?.getAttribute('data-median')).toBe('2.845');
    expect(total?.getAttribute('data-worst')).toBe('7.289');
  });

  it('sorts the finished list by cost', () => {
    const { cost, project, scene, draw, pass } = setup();
    render(
      <CostCapture cost={cost} project={project} scope={SHOW} onAir={false} />,
    );
    press('5 s');
    act(() => {
      draw(0.2);
    });
    pass(5000);
    const heads = () =>
      screen.getAllByRole('rowheader').map((head) => head.textContent);
    expect(heads().slice(0, 3)).toEqual([
      scene.name,
      'Start from an empty picture',
      'Between draws',
    ]);
    const sort = screen.getByRole('button', { name: 'Sort by cost' });
    expect(sort.getAttribute('aria-pressed')).toBe('false');
    expect(
      within(screen.getByRole('group', { name: 'The list' }))
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual(['Sort by cost', 'Copy']);
    press('Sort by cost');
    expect(sort.getAttribute('aria-pressed')).toBe('true');
    expect(heads().slice(0, 2)).toEqual([
      'Between draws',
      `${scene.name} · Start from an empty picture`,
    ]);
  });

  it("scales the app's work alone when nothing was drawn", () => {
    const { cost, project, pass, clock } = setup();
    render(
      <CostCapture cost={cost} project={project} scope={SHOW} onAir={false} />,
    );
    press('5 s');
    cost.work.time('reactions', () => {
      clock(100);
    });
    pass(5000);
    const fill = screen
      .getByRole('row', { name: /^The app's own work/ })
      .querySelector('.meter-groove b');
    const width = Number.parseFloat(
      /width: ([\d.]+)%/.exec(fill?.getAttribute('style') ?? '')?.[1] ?? 'NaN',
    );
    expect(width).toBeCloseTo((((100 / 5100) * 100) / 5) * 100, 0);
  });

  it("scales every bar to the app's work when it is the largest share", () => {
    const { cost, project, draw, pass, clock } = setup();
    render(
      <CostCapture cost={cost} project={project} scope={SHOW} onAir={false} />,
    );
    press('2 s');
    act(() => {
      draw(1);
      draw(1);
    });
    cost.work.time('reactions', () => {
      clock(1000);
    });
    pass(1000);
    const table = screen.getByRole('table', {
      name: 'Median and worst frame over 2 seconds. Budget is the share of one frame; a full bar is 50%.',
    });
    const fill = within(table)
      .getByRole('row', { name: /^Start from an empty picture/ })
      .querySelector('.meter-groove b');
    expect(fill?.getAttribute('style')).toBe('width: 12%;');
  });

  it('reads No frame drawn, never 0 ms, when nothing was drawn', () => {
    const { cost, project, pass } = setup();
    render(
      <CostCapture cost={cost} project={project} scope={SHOW} onAir={false} />,
    );
    press('5 s');
    pass(5000);
    expect(screen.getAllByText('No frame drawn')).toHaveLength(3);
    screen.getByText('Frames drawn: 0');
    expect(screen.queryByText(/Median frame/)).toBeNull();
    expect(
      screen.getByRole('row', { name: /^Preparing the frame/ }).textContent,
    ).toBe('Preparing the frameNo frame drawn');
  });

  it('shows how far the GPU was behind, in frames, warning from 1.5 frames', () => {
    const { cost, project, draw, pass } = setup();
    render(
      <CostCapture cost={cost} project={project} scope={SHOW} onAir={false} />,
    );
    press('2 s');
    act(() => {
      draw(1, true, 12);
      draw(1, true, 28);
      draw(1, true, 30);
    });
    pass(2000);
    const line = screen.getByRole('row', { name: /^GPU behind/ });
    expect(
      within(line)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['28.0 ms', '30.0 ms', '1.7 frames']);
    within(line).getByRole('img', { name: '1.5 frames behind or more' });
    screen.getByText(
      'Median frame 1.5 ms · worst frame 1.5 ms · frame budget 16.7 ms at 60 fps',
    );
  });

  it('shows no sign while the GPU is under 1.5 frames behind', () => {
    const { cost, project, draw, pass } = setup();
    render(
      <CostCapture cost={cost} project={project} scope={SHOW} onAir={false} />,
    );
    press('2 s');
    act(() => {
      draw(1, true, 13);
    });
    pass(2000);
    const line = screen.getByRole('row', { name: /^GPU behind/ });
    expect(line.textContent).toBe('GPU behind13.0 ms13.0 ms0.8 frames');
    expect(
      screen.queryByRole('img', { name: '1.5 frames behind or more' }),
    ).toBeNull();
  });

  it('says so when this machine gives no GPU timing', () => {
    const { cost, project, draw, pass } = setup();
    render(
      <CostCapture cost={cost} project={project} scope={SHOW} onAir={false} />,
    );
    press('5 s');
    act(() => {
      draw(1, false);
    });
    pass(5000);
    screen.getByText('GPU times: Unavailable on this runtime');
    expect(screen.queryByRole('button', { name: 'Sort by cost' })).toBeNull();
    within(screen.getByRole('group', { name: 'Copy the capture' })).getByRole(
      'button',
      { name: 'Copy' },
    );
    expect(screen.queryByRole('img', { name: /^Frame times/ })).toBeNull();
    expect(
      screen.getByRole('row', { name: /^Preparing the frame/ }).textContent,
    ).toContain('0.3 ms');
  });

  it("draws each line's median as a bar in its part's color, on one scale", () => {
    const { cost, project, draw, pass } = setup();
    render(
      <CostCapture cost={cost} project={project} scope={SHOW} onAir={false} />,
    );
    press('2 s');
    act(() => {
      draw(1);
      draw(2);
      draw(6);
    });
    pass(2000);
    const table = screen.getByRole('table', {
      name: 'Median and worst frame over 2 seconds. Budget is the share of one frame; a full bar is 15%.',
    });
    const bar = (name: string) => {
      const row = within(table).getByRole('row', {
        name: new RegExp(`^${name}`),
      });
      const fill = row.querySelector('.meter-groove b');
      return [fill?.className, fill?.getAttribute('style')];
    };
    expect(bar('Start from an empty picture')).toEqual([
      'part-sources',
      'width: 80%;',
    ]);
    expect(bar('Between draws')[0]).toBe('part-between');
    const other = screen.getByRole('row', { name: /^Preparing the frame/ });
    expect(other.querySelector('.meter-groove b')?.className).toBe(
      'part-prepare',
    );
  });

  it('draws each frame over the capture, a frame longer than one in orange', () => {
    const { cost, project, draw, pass } = setup();
    render(
      <CostCapture cost={cost} project={project} scope={SHOW} onAir={false} />,
    );
    press('2 s');
    act(() => {
      draw(1);
      draw(20);
      draw(2);
    });
    pass(2000);
    const graph = screen.getByRole('img', {
      name: 'Frame times over 2 seconds: median 2.5 ms, worst 20.5 ms, budget 16.7 ms',
    });
    const columns = [...graph.querySelectorAll('.frame-graph-columns i')];
    expect(columns.map((column) => column.className)).toEqual(['', 'over', '']);
    expect(graph.textContent).toContain('20.5 ms');
    const percentOf = (element: Element | undefined | null, name: string) =>
      Number.parseFloat(
        new RegExp(`${name}: ([\\d.]+)%`).exec(
          element?.getAttribute('style') ?? '',
        )?.[1] ?? 'NaN',
      );
    expect(percentOf(columns[1], 'height')).toBeCloseTo(80);
    expect(percentOf(columns[0], 'height')).toBeCloseTo((1.5 / 25.625) * 100);
    const worst = graph.querySelector('.frame-graph-worst');
    expect(percentOf(worst, 'left')).toBeCloseTo(50);
    expect(percentOf(worst, 'bottom')).toBeCloseTo(80);
  });

  it('says the GPU fell behind when it timed none of the frames drawn', () => {
    const { cost, project, late, pass } = setup();
    render(
      <CostCapture cost={cost} project={project} scope={SHOW} onAir={false} />,
    );
    press('5 s');
    act(() => {
      late();
      late();
    });
    pass(5000);
    screen.getByText('GPU times: none came back, the GPU fell behind');
    screen.getByText('Frames drawn: 2');
    expect(screen.queryByRole('button', { name: 'Sort by cost' })).toBeNull();
  });

  it('captures again from a finished one, which stays until the new one ends', () => {
    const { cost, project, draw, pass } = setup();
    render(
      <CostCapture cost={cost} project={project} scope={SHOW} onAir={false} />,
    );
    press('5 s');
    pass(5000);
    screen.getByText('Frames drawn: 0');
    press('2 s');
    expect(cost.state.getState().capture.stage).toBe('running');
    screen.getByText('Frames drawn: 0');
    press('Stop capture');
    expect(cost.state.getState().capture.stage).toBe('done');
    screen.getByText('Frames drawn: 0');
    press('2 s');
    act(() => {
      draw(1);
    });
    pass(2000);
    screen.getByText('Frames drawn: 1');
    expect(screen.queryByText('Frames drawn: 0')).toBeNull();
  });

  it('asks first while On Air, naming what it measures', () => {
    const { cost, project } = setup();
    render(<CostCapture cost={cost} project={project} scope={SHOW} onAir />);
    press('10 s');
    expect(cost.state.getState().capture.stage).toBe('idle');
    const ask = screen.getByRole('group', {
      name: 'Capture The whole show while On Air',
    });
    within(ask).getByText('The capture adds load to the show for 10 seconds.');
    fireEvent.click(within(ask).getByRole('button', { name: 'Cancel' }));
    expect(cost.state.getState().capture.stage).toBe('idle');
    press('2 s');
    press('Start capture');
    expect(cost.state.getState().capture).toMatchObject({
      stage: 'running',
      seconds: 2,
    });
  });

  it('keeps only the scene from Prepare, and shows a capture of something else', () => {
    const { cost, project, scene, draw, pass } = setup();
    render(
      <CostCapture
        cost={cost}
        project={project}
        scope={{ kind: 'scene', sceneId: scene.id }}
        onAir={false}
      />,
    );
    press('5 s');
    expect(cost.state.getState().capture).toMatchObject({
      scope: { kind: 'scene', sceneId: scene.id },
    });
    act(() => {
      draw(1);
    });
    pass(5000);
    expect(screen.queryByRole('rowheader', { name: 'Outputs' })).toBeNull();
    screen.getByRole('rowheader', { name: 'Start from an empty picture' });
    act(() => {
      cost.start({ scope: SHOW, seconds: 5 });
    });
    expect(screen.getByRole('status').textContent).toBe(
      'Another capture is running: The whole show.',
    );
    screen.getByRole('rowheader', { name: 'Start from an empty picture' });
    press('Stop capture');
    expect(cost.state.getState().capture).toMatchObject({
      stage: 'done',
      scope: { kind: 'scene', sceneId: scene.id },
    });
  });

  it('shows a covered layer as a plain line, marked with its layer', () => {
    const { cost, project, scene, frame, pass } = setup();
    const [under] = scene.layers;
    if (!under) throw new Error('a new scene has a layer');
    const top = { ...under, id: 'top' as typeof under.id, name: 'Top' };
    const stacked: Project = {
      ...project,
      scenes: [{ ...scene, layers: [under, top] }],
    };
    render(
      <CostCapture
        cost={cost}
        project={stacked}
        scope={{ kind: 'scene', sceneId: scene.id }}
        onAir={false}
        marked={under.id}
      />,
    );
    press('5 s');
    act(() => {
      frame(
        [
          { owner: { part: 'clear', render: scene.id }, ms: 1 },
          {
            owner: { part: 'source', render: scene.id, layerId: top.id },
            ms: 2,
          },
          {
            owner: { part: 'blend', render: scene.id, layerId: top.id },
            ms: 1,
          },
        ],
        [{ render: scene.id, layerId: under.id, by: top.id }],
      );
    });
    pass(5000);
    const row = screen
      .getByRole('rowheader', { name: 'Covered by Top' })
      .closest('tr');
    expect(row?.className).not.toBe('cost-head');
    expect(row?.getAttribute('aria-current')).toBe('true');
    expect(within(row as HTMLElement).queryAllByRole('cell')).toEqual([]);
  });

  it('marks the lines of the selected layer or effect', () => {
    const { cost, project, scene, frame, pass } = setup();
    const [layer] = scene.layers;
    if (!layer) throw new Error('a new scene has a layer');
    const view = render(
      <CostCapture
        cost={cost}
        project={project}
        scope={{ kind: 'scene', sceneId: scene.id }}
        onAir={false}
        marked={layer.id}
      />,
    );
    press('5 s');
    act(() => {
      frame([
        { owner: { part: 'clear', render: scene.id }, ms: 1 },
        {
          owner: { part: 'source', render: scene.id, layerId: layer.id },
          ms: 2,
        },
      ]);
    });
    pass(5000);
    const marked = () =>
      screen
        .getAllByRole('row')
        .filter((row) => row.getAttribute('aria-current') === 'true')
        .map((row) => within(row).getByRole('rowheader').textContent);
    expect(marked()).toEqual(['Gradient']);
    view.rerender(
      <CostCapture
        cost={cost}
        project={project}
        scope={{ kind: 'scene', sceneId: scene.id }}
        onAir={false}
        marked="other"
      />,
    );
    expect(marked()).toEqual([]);
  });
});

describe('the video and camera lines', () => {
  it('tells the frames of each source against its own rate, when its media gives one', () => {
    const { project, scene } = setup();
    const sourceId = scene.layers[0]?.source.id;
    if (!sourceId) throw new Error('a new scene has a layer');
    const line = { sourceId, arriving: 25.4, skipped: 2, ownMs: 0.21 };
    const view = render(
      <MediaLines project={project} media={[{ ...line, rate: 29.6 }]} />,
    );
    screen.getByText(
      'Layer 1: 25 of 30 frames a second · 2 skipped · 0.2 ms of the app per frame',
    );
    expect(screen.queryByText('None playing.')).toBeNull();
    view.rerender(
      <MediaLines project={project} media={[{ ...line, rate: undefined }]} />,
    );
    screen.getByText(
      'Layer 1: 25 frames a second · 2 skipped · 0.2 ms of the app per frame',
    );
  });
});

describe('scopes', () => {
  const one: CaptureScope = { kind: 'scene', sceneId: 'one' as SceneId };
  const two: CaptureScope = { kind: 'scene', sceneId: 'two' as SceneId };

  it('tells the same capture from another', () => {
    expect(sameScope(SHOW, SHOW)).toBe(true);
    expect(sameScope(one, one)).toBe(true);
    expect(sameScope(one, two)).toBe(false);
    expect(sameScope(SHOW, one)).toBe(false);
    expect(sameScope(one, SHOW)).toBe(false);
  });

  it('names a scene that is gone', () => {
    const project = { scenes: [] } as unknown as Project;
    expect(scopeName(project, one)).toBe('A removed scene');
  });
});

describe('the totals in Full', () => {
  const values = () =>
    Object.fromEntries(
      screen
        .getAllByRole('term')
        .map((term) => [
          term.textContent,
          term.nextElementSibling?.textContent,
        ]),
    );

  it('copies the totals of this moment; nothing to copy while measuring', async () => {
    const { cost, project, draw, pass } = setup();
    render(<CostTotals cost={cost} project={project} shown />);
    expect(
      screen
        .getByRole('button', { name: 'Copy' })
        .getAttribute('aria-disabled'),
    ).toBe('true');
    act(() => {
      draw(1);
    });
    pass(500);
    const copied = await copy();
    expect(copied.split('\n').slice(0, 3)).toEqual([
      'Show · live totals · 60 fps · Render quality Balanced',
      'Item\tTime (ms)\tBudget',
      expect.stringMatching(/^One frame\t\d+\.\d\d\t\d+%$/),
    ]);
  });

  it('measures only while shown', () => {
    const { cost, project, measuring } = setup();
    const view = render(
      <CostTotals cost={cost} project={project} shown={false} />,
    );
    expect(measuring()).toBe(false);
    view.rerender(<CostTotals cost={cost} project={project} shown />);
    expect(measuring()).toBe(true);
    view.rerender(<CostTotals cost={cost} project={project} shown={false} />);
    expect(measuring()).toBe(false);
    view.rerender(<CostTotals cost={cost} project={project} shown />);
    view.unmount();
    expect(measuring()).toBe(false);
  });

  it('keeps every line in place: measuring, then each value or why not', () => {
    const { cost, project, draw, pass } = setup();
    render(<CostTotals cost={cost} project={project} shown />);
    const names = Object.keys(values());
    expect(names).toEqual([
      'One frame',
      'Sources and layers',
      'Effects and masks',
      'Mapping onto the outputs',
      'Between draws',
      'Preparing the frame',
      'GPU behind',
      "The app's own work",
      'Audio analysis',
      'Video and camera sources',
      'Showing the picture',
    ]);
    expect(values()).toMatchObject({
      'One frame': 'Measuring…',
      'Sources and layers': 'Measuring…',
      'GPU behind': 'Measuring…',
      'Audio analysis': 'Unavailable on this runtime',
      'Showing the picture': 'Unavailable on this runtime',
    });
    act(() => {
      draw(2);
      draw(4);
    });
    pass(500);
    expect(Object.keys(values())).toEqual(names);
    expect(values()).toMatchObject({
      'One frame': '3.8 ms of 16.7 ms at 60 fps · 22%',
      'Sources and layers': '3.0 ms · 18%',
      'Effects and masks': '< 0.1 ms · 0%',
      'Between draws': '0.5 ms · 3%',
      'Preparing the frame': '0.3 ms · 2%',
      "The app's own work": '< 0.1 ms · 0%',
    });
  });

  it('reads No frame drawn while the picture is still, Unavailable without GPU timing', () => {
    const { cost, project, draw, pass } = setup();
    render(<CostTotals cost={cost} project={project} shown />);
    pass(500);
    expect(values()).toMatchObject({
      'One frame': 'No frame drawn',
      'Sources and layers': 'No frame drawn',
      'Preparing the frame': 'No frame drawn',
      'GPU behind': 'No frame drawn',
    });
    act(() => {
      draw(1, false);
    });
    pass(500);
    expect(values()).toMatchObject({
      'One frame': 'Unavailable on this runtime',
      'Sources and layers': 'Unavailable on this runtime',
      'Between draws': 'Unavailable on this runtime',
      'Preparing the frame': '0.3 ms · 2%',
    });
  });

  it('reads GPU fell behind when no frame drawn was timed', () => {
    const { cost, project, late, pass } = setup();
    render(<CostTotals cost={cost} project={project} shown />);
    act(() => {
      late();
    });
    pass(500);
    expect(values()).toMatchObject({
      'One frame': 'GPU fell behind',
      'Sources and layers': 'GPU fell behind',
      'Between draws': 'GPU fell behind',
      'Preparing the frame': '0.3 ms · 2%',
    });
  });
});

const termNamed = (name: string) => {
  const found = screen
    .getAllByRole('term')
    .find((term) => term.textContent === name);
  if (!found) throw new Error(`No term ${name}`);
  return found;
};

describe('the frame bar in Full', () => {
  it('lays the parts of one frame side by side, each name in its color', () => {
    const { cost, project, draw, pass } = setup();
    render(<CostTotals cost={cost} project={project} shown />);
    expect(screen.queryByRole('img', { name: /^One frame/ })).toBeNull();
    act(() => {
      draw(1);
    });
    pass(500);
    const bar = screen.getByRole('img', { name: /^One frame: / });
    expect(bar.getAttribute('aria-label')).toBe(
      "One frame: Sources and layers 1.0 ms, Effects and masks < 0.1 ms, Mapping onto the outputs < 0.1 ms, Between draws 0.5 ms, Preparing the frame 0.3 ms, The app's own work < 0.1 ms; budget 16.7 ms",
    );
    expect(
      [...bar.querySelectorAll('.frame-bar-track i')].map(
        (part) => part.className,
      ),
    ).toEqual([
      'part-sources',
      'part-effects',
      'part-outputs',
      'part-between',
      'part-prepare',
      'part-work',
    ]);
    expect(bar.querySelector('.frame-bar-overrun')).toBeNull();
    const term = termNamed('Effects and masks');
    expect(term.querySelector('.part-dot.part-effects')).not.toBeNull();
    expect(screen.queryByRole('img', { name: 'Over budget' })).toBeNull();
  });

  it('gives how far the GPU is behind, in frames, warning from 1.5 frames', () => {
    const { cost, project, draw, pass } = setup();
    render(<CostTotals cost={cost} project={project} shown />);
    act(() => {
      draw(1, true, 13);
    });
    pass(500);
    const value = () =>
      termNamed('GPU behind').nextElementSibling as HTMLElement;
    expect(value().textContent).toBe('13.0 ms · 0.8 frames');
    expect(
      screen.queryByRole('img', { name: '1.5 frames behind or more' }),
    ).toBeNull();
    act(() => {
      draw(1, true, 40);
    });
    pass(500);
    within(value()).getByRole('img', { name: '1.5 frames behind or more' });
    expect(value().textContent).toBe('40.0 ms · 2.4 frames');
  });

  it('marks the overrun, and the One frame line warns, past one frame', () => {
    const { cost, project, draw, pass } = setup();
    render(<CostTotals cost={cost} project={project} shown />);
    act(() => {
      draw(20);
    });
    pass(500);
    const bar = screen.getByRole('img', { name: /^One frame: / });
    expect(bar.querySelector('.frame-bar-overrun')).not.toBeNull();
    const frame = termNamed('One frame');
    const value = frame.nextElementSibling as HTMLElement;
    within(value).getByRole('img', { name: 'Over budget' });
    expect(value.textContent).toMatch(/^2\d\.\d ms of 16\.7 ms/);
  });
});

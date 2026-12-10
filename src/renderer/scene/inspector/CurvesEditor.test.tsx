import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useStore } from 'zustand';
import { addEffect, setEffectParameter } from '../../../domain/effect-edits';
import type { EffectId } from '../../../domain/project';
import {
  createProjectStore,
  type ProjectStore,
} from '../../../domain/project-store';
import { testId } from '../../../domain/test-ids';
import { effectFile } from '../../../effects';
import { newProject } from '../../test-kit';
import { CurvesEditor } from './CurvesEditor';

const FX = testId(900) as EffectId;

function Harness({ store }: { store: ProjectStore }) {
  const effect = useStore(
    store,
    (state) => state.project.scenes[0]?.layers[0]?.effects[0],
  );
  const file = effectFile('color.curves');
  if (!effect || file?.kind !== 'plain' || !file.points) return null;
  return <CurvesEditor effect={effect} field={file.points} store={store} />;
}

function setUp() {
  const store = createProjectStore(newProject());
  const layer = store.getState().project.scenes[0]?.layers[0];
  if (!layer) throw new Error('No layer.');
  store.commit(addEffect(layer.id, 'color.curves', FX));
  render(<Harness store={store} />);
  const graph = screen.getByRole('group', { name: 'Combined curve' });
  graph.getBoundingClientRect = () =>
    ({ left: 0, top: 0, width: 100, height: 100 }) as DOMRect;
  const effect = () =>
    store.getState().project.scenes[0]?.layers[0]?.effects[0];
  return { store, graph, effect };
}

const points = () => screen.queryAllByRole('button', { name: /^Point / });

const drawn = (graph: Element) =>
  (graph.querySelector('.curves-line')?.getAttribute('d') ?? '')
    .split(' L')
    .map((part) => part.replace('M', '').split(' ').map(Number));

describe('the Curves editor', () => {
  it('starts with each channel straight: its two ends', () => {
    setUp();
    expect(points().map((point) => point.getAttribute('aria-label'))).toEqual([
      'Point 1: 0, 0',
      'Point 2: 100, 100',
    ]);
  });

  it('adds a point where it is clicked, and drags it as one Undo step', () => {
    const { store, graph, effect } = setUp();
    const before = store.getState().undoStack.length;
    fireEvent.pointerDown(graph, { button: 0, clientX: 25, clientY: 60 });
    fireEvent.pointerMove(graph, { clientX: 30, clientY: 50 });
    fireEvent.pointerUp(graph);
    expect(effect()?.points?.combined).toEqual([
      [0, 0],
      [0.3, 0.5],
      [1, 1],
    ]);
    expect(store.getState().undoStack.length).toBe(before + 1);
  });

  it('keeps each channel’s own curve', () => {
    const { graph, effect } = setUp();
    const group = screen.getByRole('group', { name: 'Channel' });
    fireEvent.click(within(group).getByRole('button', { name: 'Red' }));
    const red = screen.getByRole('group', { name: 'Red curve' });
    expect(red).toBe(graph);
    fireEvent.pointerDown(red, { button: 0, clientX: 50, clientY: 20 });
    fireEvent.pointerUp(red);
    expect(effect()?.points).toEqual({
      red: [
        [0, 0],
        [0.5, 0.8],
        [1, 1],
      ],
    });
  });

  it('takes a point out by right-click or Delete, never an end', () => {
    const { graph, effect } = setUp();
    fireEvent.pointerDown(graph, { button: 0, clientX: 40, clientY: 40 });
    fireEvent.pointerUp(graph);
    fireEvent.pointerDown(graph, { button: 0, clientX: 70, clientY: 10 });
    fireEvent.pointerUp(graph);
    expect(points()).toHaveLength(4);
    fireEvent.contextMenu(points()[1] as Element);
    expect(points()).toHaveLength(3);
    fireEvent.keyDown(points()[1] as Element, { key: 'Delete' });
    expect(effect()?.points).toBeUndefined();
    fireEvent.contextMenu(points()[0] as Element);
    expect(points()).toHaveLength(2);
  });

  it('moves a focused point with the arrows, an end up and down only', () => {
    const { effect } = setUp();
    const [start] = points();
    fireEvent.keyDown(start as Element, { key: 'ArrowUp', shiftKey: true });
    fireEvent.keyDown(start as Element, { key: 'ArrowRight' });
    expect(effect()?.points?.combined?.[0]).toEqual([0, 0.1]);
  });

  it('moves a middle point every way, takes it out by Backspace, and ignores other keys', () => {
    const { graph, effect } = setUp();
    fireEvent.pointerDown(graph, { button: 0, clientX: 50, clientY: 50 });
    fireEvent.pointerUp(graph);
    const middle = () => points()[1] as Element;
    fireEvent.keyDown(middle(), { key: 'ArrowLeft' });
    fireEvent.keyDown(middle(), { key: 'ArrowDown', shiftKey: true });
    fireEvent.keyDown(middle(), { key: 'Enter' });
    const [x = 0, y = 0] = effect()?.points?.combined?.[1] ?? [];
    expect(x).toBeCloseTo(0.49);
    expect(y).toBeCloseTo(0.4);
    fireEvent.keyDown(middle(), { key: 'Backspace' });
    expect(points()).toHaveLength(2);
  });

  it('drags a point it holds, and nothing once let go', () => {
    const { graph, effect } = setUp();
    fireEvent.pointerDown(graph, { button: 0, clientX: 50, clientY: 50 });
    fireEvent.pointerUp(graph);
    fireEvent.pointerMove(graph, { clientX: 10, clientY: 10 });
    expect(effect()?.points?.combined?.[1]).toEqual([0.5, 0.5]);
    fireEvent.pointerDown(points()[1] as Element, { button: 0 });
    fireEvent.pointerMove(graph, { clientX: 60, clientY: 30 });
    fireEvent.pointerCancel(graph);
    fireEvent.pointerMove(graph, { clientX: 10, clientY: 10 });
    expect(effect()?.points?.combined?.[1]).toEqual([0.6, 0.7]);
  });

  it('adds nothing on a right press, nor on a graph not laid out', () => {
    const { graph, effect } = setUp();
    fireEvent.pointerDown(graph, { button: 2, clientX: 50, clientY: 50 });
    graph.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 0, height: 0 }) as DOMRect;
    fireEvent.pointerDown(graph, { button: 0, clientX: 50, clientY: 50 });
    expect(effect()?.points).toBeUndefined();
  });

  it('draws the line from its 65 samples, Smooth or Linear', () => {
    const { store, graph, effect } = setUp();
    const straight = drawn(graph);
    expect(straight).toHaveLength(65);
    expect(straight[0]).toEqual([0, 100]);
    expect(straight[32]).toEqual([50, 50]);
    expect(straight[64]).toEqual([100, 0]);
    fireEvent.pointerDown(graph, { button: 0, clientX: 50, clientY: 20 });
    fireEvent.pointerUp(graph);
    expect(drawn(graph)[32]?.[1]).toBeCloseTo(20);
    expect(drawn(graph)[16]?.[1]).not.toBeCloseTo(60);
    const fx = effect();
    if (!fx) throw new Error('No effect.');
    act(() => {
      store.commit(setEffectParameter(fx, 'interpolation', 'linear'));
    });
    expect(drawn(graph)[16]?.[0]).toBe(25);
    expect(drawn(graph)[16]?.[1]).toBeCloseTo(60);
  });

  it('places each point and the frame on the graph, y up', () => {
    const { graph } = setUp();
    fireEvent.pointerDown(graph, { button: 0, clientX: 25, clientY: 60 });
    fireEvent.pointerUp(graph);
    const middle = points()[1];
    expect(Number(middle?.getAttribute('cx'))).toBeCloseTo(25);
    expect(Number(middle?.getAttribute('cy'))).toBeCloseTo(60);
    expect(middle).toHaveAttribute('tabindex', '0');
    const frame = graph.querySelector('.curves-frame');
    expect(
      ['x', 'y', 'width', 'height'].map((name) => frame?.getAttribute(name)),
    ).toEqual(['0', '0', '100', '100']);
    const lines = [...graph.querySelectorAll('.curves-grid line')].map((line) =>
      ['x1', 'y1', 'x2', 'y2'].map((name) => line.getAttribute(name)),
    );
    expect(lines).toEqual([
      ['25', '0', '25', '100'],
      ['0', '25', '100', '25'],
      ['50', '0', '50', '100'],
      ['0', '50', '100', '50'],
      ['75', '0', '75', '100'],
      ['0', '75', '100', '75'],
    ]);
    const identity = graph.querySelector('.curves-identity');
    expect(
      ['x1', 'y1', 'x2', 'y2'].map((name) => identity?.getAttribute(name)),
    ).toEqual(['0', '100', '100', '0']);
  });

  it('reads a click from the graph’s own corner', () => {
    const { graph, effect } = setUp();
    graph.getBoundingClientRect = () =>
      ({ left: 10, top: 20, width: 100, height: 100 }) as DOMRect;
    fireEvent.pointerDown(graph, { button: 0, clientX: 35, clientY: 80 });
    fireEvent.pointerUp(graph);
    const [x = 0, y = 0] = effect()?.points?.combined?.[1] ?? [];
    expect(x).toBeCloseTo(0.25);
    expect(y).toBeCloseTo(0.4);
  });

  it('adds and drags nothing while the graph has no width or no height', () => {
    const { graph, effect } = setUp();
    for (const box of [
      { width: 0, height: 100 },
      { width: 100, height: 0 },
    ]) {
      graph.getBoundingClientRect = () =>
        ({ left: 0, top: 0, ...box }) as DOMRect;
      fireEvent.pointerDown(graph, { button: 0, clientX: 50, clientY: 50 });
    }
    expect(effect()?.points).toBeUndefined();
    graph.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 100, height: 100 }) as DOMRect;
    fireEvent.pointerDown(graph, { button: 0, clientX: 50, clientY: 50 });
    graph.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 0, height: 100 }) as DOMRect;
    fireEvent.pointerMove(graph, { clientX: 10, clientY: 10 });
    expect(effect()?.points?.combined?.[1]).toEqual([0.5, 0.5]);
  });

  it('moves a middle point straight up with ArrowUp', () => {
    const { graph, effect } = setUp();
    fireEvent.pointerDown(graph, { button: 0, clientX: 50, clientY: 50 });
    fireEvent.pointerUp(graph);
    fireEvent.keyDown(points()[1] as Element, { key: 'ArrowUp' });
    const [x = 0, y = 0] = effect()?.points?.combined?.[1] ?? [];
    expect(x).toBe(0.5);
    expect(y).toBeCloseTo(0.51);
  });

  it('grays Reset on a straight channel only', () => {
    const { graph } = setUp();
    const reset = () =>
      screen.getByRole('button', { name: 'Reset Combined curve' });
    expect(reset()).toHaveAttribute('aria-disabled', 'true');
    fireEvent.pointerDown(graph, { button: 0, clientX: 50, clientY: 50 });
    fireEvent.pointerUp(graph);
    expect(reset()).toHaveAttribute('aria-disabled', 'false');
  });

  it('changes nothing with Reset on a straight channel', () => {
    const { store } = setUp();
    const before = store.getState().undoStack.length;
    fireEvent.click(
      screen.getByRole('button', { name: 'Reset Combined curve' }),
    );
    expect(store.getState().undoStack.length).toBe(before);
  });

  it('puts the channel straight again with Reset', () => {
    const { graph, effect } = setUp();
    fireEvent.pointerDown(graph, { button: 0, clientX: 40, clientY: 40 });
    fireEvent.pointerUp(graph);
    fireEvent.click(
      screen.getByRole('button', { name: 'Reset Combined curve' }),
    );
    expect(effect()?.points).toBeUndefined();
  });
});

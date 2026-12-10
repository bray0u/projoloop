import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { defaultBlend } from '../../domain/edge-blend';
import { createProjectStore } from '../../domain/project-store';
import type { Point } from '../../domain/projection';
import { newProject } from '../test-kit';
import { BlendBands, bandPlace, nudged, widthAt } from './BlendBands';

const LEFT: Point = [-1, 0];
const UP: Point = [0, -1];
const RIGHT: Point = [1, 0];
const DOWN: Point = [0, 1];

const render_ = { width: 1920, height: 1080 };
const frame = { width: 800, height: 450 };

describe('widthAt', () => {
  it('counts from the edge the fade starts at', () => {
    expect(widthAt('left', 0.25, render_)).toBe(480);
    expect(widthAt('right', 0.75, render_)).toBe(480);
    expect(widthAt('top', 0.2, render_)).toBe(216);
    expect(widthAt('bottom', 0.8, render_)).toBe(216);
  });

  it('stays from 1 px to 1000 px', () => {
    expect(widthAt('left', 0, render_)).toBe(1);
    expect(widthAt('left', -3, render_)).toBe(1);
    expect(widthAt('left', 0.9, render_)).toBe(1000);
  });
});

describe('nudged', () => {
  it('widens when the arrow moves the line away from its edge', () => {
    expect(nudged('left', { direction: RIGHT, large: false }, 100)).toBe(101);
    expect(nudged('left', { direction: LEFT, large: false }, 100)).toBe(99);
    expect(nudged('right', { direction: LEFT, large: false }, 100)).toBe(101);
    expect(nudged('right', { direction: RIGHT, large: true }, 100)).toBe(90);
    expect(nudged('top', { direction: DOWN, large: true }, 100)).toBe(110);
    expect(nudged('bottom', { direction: UP, large: false }, 100)).toBe(101);
    expect(nudged('bottom', { direction: DOWN, large: false }, 100)).toBe(99);
  });

  it('answers none for an arrow of the other direction', () => {
    expect(
      nudged('left', { direction: UP, large: false }, 100),
    ).toBeUndefined();
    expect(
      nudged('top', { direction: RIGHT, large: false }, 100),
    ).toBeUndefined();
  });

  it('keeps 1 to 1000 px', () => {
    expect(nudged('left', { direction: LEFT, large: true }, 5)).toBe(1);
    expect(nudged('left', { direction: RIGHT, large: true }, 995)).toBe(1000);
  });
});

describe('bandPlace', () => {
  it('puts a left fade’s line at its width, scaled to the frame, label inside', () => {
    const place = bandPlace('left', 480, frame, render_);
    expect(place.line).toEqual({ x1: 200, x2: 200, y1: 0, y2: 450 });
    expect(place.knob).toEqual({ x: 196, y: 211, width: 8, height: 28 });
    expect(place.label).toEqual({ x: 214, y: 229, anchor: 'start' });
  });

  it('puts a right fade’s line from the right and its label to the left of it', () => {
    const place = bandPlace('right', 480, frame, render_);
    expect(place.line.x1).toBe(600);
    expect(place.label).toEqual({ x: 586, y: 229, anchor: 'end' });
  });

  it('puts a top fade’s line down from the top, a bottom one up from the bottom', () => {
    const top = bandPlace('top', 216, frame, render_);
    expect(top.line).toEqual({ x1: 0, x2: 800, y1: 90, y2: 90 });
    expect(top.knob).toEqual({ x: 386, y: 86, width: 28, height: 8 });
    expect(top.label).toEqual({ x: 400, y: 112, anchor: 'middle' });
    const bottom = bandPlace('bottom', 216, frame, render_);
    expect(bottom.line.y1).toBe(360);
    expect(bottom.label.y).toBe(346);
  });
});

describe('BlendBands while the output cannot be edited', () => {
  it('has a knob that takes no focus, press or key', () => {
    Element.prototype.setPointerCapture = () => undefined;
    const store = createProjectStore(newProject());
    const outputId =
      store.getState().project.projectionArrangement.outputDestinations[0]!.id;
    const blend = defaultBlend();
    blend.right.widthPx = 100;
    render(
      <svg>
        <BlendBands
          outputId={outputId}
          blend={blend}
          frame={frame}
          render={render_}
          store={store}
          editable={false}
          pointOf={() => [0.5, 0.5]}
        />
      </svg>,
    );
    const knob = screen.getByRole('slider', { name: 'Right edge blend width' });
    expect(knob).toHaveAttribute('tabindex', '-1');
    fireEvent.pointerDown(knob, { button: 0 });
    fireEvent.pointerMove(knob, { clientX: 10, clientY: 10 });
    fireEvent.keyDown(knob, { key: 'ArrowLeft' });
    expect(store.getState().undoStack).toEqual([]);
  });
});

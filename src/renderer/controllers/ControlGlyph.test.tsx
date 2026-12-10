import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Control } from '../../domain/definitions/controls';
import { ControlGlyph, GlyphDefs } from './ControlGlyph';

const button = (index: number): Control => ({ type: 'button', index });
const axis = (index: number): Control => ({ type: 'axis', index });

function glyph(name: string) {
  return screen.getByRole('img', { name });
}

describe('ControlGlyph', () => {
  it('draws a key as a keycap, named and described by the key', () => {
    render(<ControlGlyph control={{ type: 'key', code: 'ArrowUp' }} />);
    const key = glyph('Arrow Up');
    expect(key).toHaveTextContent('↑');
    expect(key).toHaveClass('glyph-key', 'glyph-size-row');
    expect(key).toHaveAttribute('data-tip', 'Arrow Up');
    expect(key).not.toHaveClass('off');
  });

  it.each([
    [0, 'A', 'glyph-a'],
    [1, 'B', 'glyph-b'],
    [2, 'X', 'glyph-x'],
    [3, 'Y', 'glyph-y'],
  ])('draws face button %d as %s in its own color', (index, letter, color) => {
    render(<ControlGlyph control={button(index)} />);
    expect(glyph(letter)).toHaveTextContent(letter);
    expect(glyph(letter)).toHaveClass('glyph-face', color);
  });

  it('draws bumpers and triggers with their short letters and full names', () => {
    render(
      <>
        <ControlGlyph control={button(4)} />
        <ControlGlyph control={button(7)} size="tile" />
      </>,
    );
    expect(glyph('Left bumper')).toHaveTextContent('LB');
    expect(glyph('Left bumper')).toHaveClass('glyph-bumper');
    expect(glyph('Right trigger')).toHaveTextContent('RT');
    expect(glyph('Right trigger')).toHaveClass(
      'glyph-trigger',
      'glyph-size-tile',
    );
  });

  it('draws a stick with its letter, wide when it moves sideways and tall when up and down', () => {
    render(
      <>
        <ControlGlyph control={axis(0)} />
        <ControlGlyph control={axis(3)} size="bind" />
      </>,
    );
    const sideways = glyph('Left stick horizontal').querySelector('svg')!;
    expect(sideways).toHaveTextContent('L');
    expect(sideways).toHaveAttribute('width', '27');
    expect(sideways).toHaveAttribute('height', '18');
    const upDown = glyph('Right stick vertical').querySelector('svg')!;
    expect(upDown).toHaveTextContent('R');
    expect(upDown).toHaveAttribute('width', '32');
    expect(upDown).toHaveAttribute('height', '48');
  });

  it.each([
    [10, 'Left stick press', 'glyph-stick-press', 'L'],
    [11, 'Right stick press', 'glyph-stick-press', 'R'],
    [8, 'View', 'glyph-system', ''],
    [9, 'Menu', 'glyph-system', ''],
    [16, 'Guide', 'glyph-system', ''],
  ])('draws button %d (%s)', (index, name, kind, letter) => {
    render(<ControlGlyph control={button(index)} />);
    expect(glyph(name)).toHaveClass(kind);
    expect(glyph(name).querySelector('svg')).toHaveTextContent(letter);
  });

  it.each([
    [12, 'Up', '9.8', '2.8'],
    [13, 'Down', '9.8', '15'],
    [14, 'Left', '2.8', '9.8'],
    [15, 'Right', '15', '9.8'],
  ])('lights the %s arm of the directional pad', (index, name, x, y) => {
    render(<ControlGlyph control={button(index)} />);
    const arm = glyph(name).querySelector('rect')!;
    expect(arm).toHaveAttribute('x', x);
    expect(arm).toHaveAttribute('y', y);
    expect(arm).toHaveAttribute('fill', 'url(#glyph-lit)');
  });

  it('numbers the controls of a controller without the standard layout', () => {
    render(
      <>
        <ControlGlyph control={button(6)} standard={false} />
        <ControlGlyph control={axis(2)} standard={false} />
      </>,
    );
    expect(glyph('Button 7')).toHaveTextContent('B7');
    expect(glyph('Button 7')).toHaveClass('glyph-numbered');
    expect(glyph('Axis 3')).toHaveTextContent('Ax 3');
  });

  it.each<[Control, string, string]>([
    [
      { type: 'note', channel: 1, number: 48 },
      'Note C3 (48), channel 1',
      'C3ch 1',
    ],
    [{ type: 'cc', channel: 2, number: 21 }, 'CC 21, channel 2', 'CC 21ch 2'],
    [{ type: 'pitch', channel: 3 }, 'Pitch bend, channel 3', 'Bendch 3'],
  ])(
    'draws MIDI %j as an icon with its code and channel',
    (control, name, shown) => {
      render(<ControlGlyph control={control} />);
      expect(glyph(name)).toHaveTextContent(shown);
      expect(glyph(name)).toHaveClass('glyph-midi');
      expect(glyph(name).querySelector('svg')).not.toBeNull();
    },
  );

  it('is flat and says so while its controller is not connected', () => {
    render(
      <>
        <ControlGlyph control={button(3)} connected={false} />
        <ControlGlyph control={button(12)} connected={false} />
        <ControlGlyph control={axis(0)} connected={false} />
        <ControlGlyph
          control={{ type: 'cc', channel: 1, number: 7 }}
          connected={false}
        />
      </>,
    );
    expect(glyph('Y')).toHaveClass('glyph-face', 'off');
    expect(glyph('Y')).toHaveAttribute(
      'data-tip',
      'Y (controller not connected)',
    );
    const pad = glyph('Up');
    expect(pad.querySelector('path')).toHaveAttribute('fill', 'none');
    expect(pad.querySelector('path')).toHaveAttribute(
      'stroke-dasharray',
      '3 2.4',
    );
    expect(pad.querySelector('rect')).toHaveAttribute('fill', 'currentColor');
    expect(pad.querySelectorAll('circle')).toHaveLength(0);
    const stick = glyph('Left stick horizontal');
    expect(stick.querySelectorAll('circle')).toHaveLength(1);
    expect(stick.querySelector('text')).toHaveAttribute('fill', 'currentColor');
    const knob = glyph('CC 7, channel 1');
    expect(knob.querySelectorAll('circle')).toHaveLength(1);
    expect(knob.querySelector('circle')).toHaveAttribute('fill', 'none');
  });

  it('draws in relief while connected', () => {
    render(<ControlGlyph control={axis(0)} />);
    const stick = glyph('Left stick horizontal');
    expect(stick.querySelectorAll('circle')).toHaveLength(2);
    expect(stick.querySelector('circle')).toHaveAttribute(
      'fill',
      'url(#glyph-well)',
    );
    expect(stick.querySelector('text')).toHaveAttribute('fill', '#17191c');
  });
});

describe('GlyphDefs', () => {
  it('holds every fill the glyphs point to, out of the way', () => {
    const { container } = render(<GlyphDefs />);
    const ids = [...container.querySelectorAll('[id]')].map((node) => node.id);
    expect(ids).toEqual([
      'glyph-dome',
      'glyph-dish',
      'glyph-body',
      'glyph-well',
      'glyph-cap',
      'glyph-lit',
    ]);
    expect(container.querySelector('svg')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
  });
});

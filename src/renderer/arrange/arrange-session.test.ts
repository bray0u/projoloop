import { describe, expect, it } from 'vitest';
import { clickedRange, createArrangeSession, openTab } from './arrange-session';

describe('opening an arrangement’s tab', () => {
  const both = [{ id: 'a' }, { id: 'b' }];
  const held = { clips: ['c1'], cursor: 4 };

  it('opens another one, with no clip selected and the cursor at the start', () => {
    const session = createArrangeSession();
    session.setState(held);
    openTab(session, both, 'b');
    expect(session.getState()).toMatchObject({
      open: 'b',
      clips: [],
      cursor: 0,
    });
  });

  it('keeps the selection and the cursor of the one already open, named or first', () => {
    const session = createArrangeSession();
    session.setState(held);
    openTab(session, both, 'a');
    expect(session.getState()).toMatchObject({ open: undefined, ...held });
    session.setState({ open: 'b' });
    openTab(session, both, 'b');
    expect(session.getState()).toMatchObject(held);
  });

  it('opens one of a list read before it was there', () => {
    const session = createArrangeSession();
    openTab(session, [], 'a');
    expect(session.getState().open).toBe('a');
  });
});

const clip = (id: string, surface: string, start: number) => ({
  id,
  surface,
  start,
});

const CLIPS = [
  clip('a', 'one', 0),
  clip('b', 'one', 16),
  clip('c', 'one', 32),
  clip('d', 'one', 48),
  clip('x', 'two', 16),
];
const [a, b, c, d, x] = CLIPS as [
  (typeof CLIPS)[0],
  (typeof CLIPS)[0],
  (typeof CLIPS)[0],
  (typeof CLIPS)[0],
  (typeof CLIPS)[0],
];

describe('a Shift+click on a clip', () => {
  it('takes its track’s clips from the anchor to it, either way, the clicked one last', () => {
    expect(clickedRange(CLIPS, { clips: ['b'], anchor: 'b' }, d)).toEqual({
      clips: ['b', 'c', 'd'],
      anchor: 'b',
    });
    expect(clickedRange(CLIPS, { clips: ['c'], anchor: 'c' }, a)).toEqual({
      clips: ['b', 'c', 'a'],
      anchor: 'c',
    });
  });

  it('replaces the selection, and keeps the other track out', () => {
    expect(
      clickedRange(CLIPS, { clips: ['x', 'd', 'b'], anchor: 'b' }, c),
    ).toEqual({ clips: ['b', 'c'], anchor: 'b' });
  });

  it('on the anchor itself, keeps it alone', () => {
    expect(clickedRange(CLIPS, { clips: ['b', 'c'], anchor: 'b' }, b)).toEqual({
      clips: ['b'],
      anchor: 'b',
    });
  });

  it('with no anchor, one on another track, one not selected or one gone: the clip alone, the new anchor', () => {
    const alone = { clips: ['c'], anchor: 'c' };
    expect(clickedRange(CLIPS, { clips: ['a'], anchor: undefined }, c)).toEqual(
      alone,
    );
    expect(clickedRange(CLIPS, { clips: ['x'], anchor: 'x' }, c)).toEqual(
      alone,
    );
    expect(clickedRange(CLIPS, { clips: ['b'], anchor: 'a' }, c)).toEqual(
      alone,
    );
    expect(clickedRange(CLIPS, { clips: ['gone'], anchor: 'gone' }, c)).toEqual(
      alone,
    );
    expect(x.surface).toBe('two');
  });
});

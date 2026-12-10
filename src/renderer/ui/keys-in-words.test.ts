import { describe, expect, it } from 'vitest';
import { APP_KEYS, type AppKey, type AppKeyId } from '../../domain/app-keys';
import type { StringId } from '../../domain/strings';

const LAYER_GRIP: readonly (readonly [AppKeyId, string])[] = [
  ['layers.drag.copy', 'ctrl drag'],
  ['layers.copy', 'ctrl+c'],
  ['layers.cut', 'ctrl+x'],
  ['layers.paste', 'ctrl+v'],
  ['layers.duplicate', 'ctrl+d'],
  ['layers.delete', 'Delete'],
  ['layers.move', 'alt+ArrowUp'],
  ['layers.move', 'alt+End'],
];

const ROW_GRIP: readonly (readonly [AppKeyId, string])[] = [
  ['inspector.delete', 'Delete'],
  ['inspector.move', 'alt+ArrowDown'],
  ['inspector.move', 'alt+Home'],
];

const NAMED_IN_WORDS: Partial<
  Record<StringId, readonly (readonly [AppKeyId, string])[]>
> = {
  'scene.grip.layer': LAYER_GRIP,
  'scene.grip.effect': LAYER_GRIP,
  'mask.grip': ROW_GRIP,
  'playlist.grip': ROW_GRIP,
  'beat.tap.hint': [['app.tap', 'anyshift+t']],
  'beat.manual.slower.tip': [
    ['settings.bpm.big', 'shift click'],
    ['settings.bpm.fine', 'alt click'],
  ],
  'arrange.clip.tip': [
    ['tracks.drag.copy', 'ctrl drag'],
    ['tracks.drag.lock', 'shift drag'],
    ['tracks.drag.free', 'alt drag'],
  ],
  'arrange.surface.tip': [['stage.drag.lock', 'shift drag']],
  'map.hint.lock': [['map.drag.lock', 'shift drag']],
  'map.hint.arrows': [['map.nudge', 'ArrowLeft']],
  'map.hint.arrows.big': [['map.nudge.big', 'shift+ArrowLeft']],
  'map.hint.point.remove': [['map.point.remove', 'Delete']],
  'map.blend.drag.across': [
    ['map.blend', 'ArrowLeft'],
    ['map.blend.big', 'shift+ArrowRight'],
  ],
  'curves.keys': [
    ['inspector.curve.remove', 'Delete'],
    ['inspector.curve.nudge', 'ArrowUp'],
  ],
  'timeline.canvas.help': [
    ['timeline.cursor', 'anyshift+ArrowLeft'],
    ['timeline.lane', 'anyshift+ArrowDown'],
    ['timeline.add', 'anyshift+Enter'],
    ['timeline.nudge', 'alt+ArrowLeft'],
    ['timeline.nudge.beat', 'alt+shift+ArrowRight'],
    ['timeline.delete', 'anyshift+Delete'],
    ['timeline.zoom.in', 'anyshift++'],
    ['timeline.zoom.out', 'anyshift+-'],
    ['timeline.fit', 'anyshift+f'],
    ['timeline.region', 'F6'],
    ['timeline.inspector', 'ctrl+i'],
    ['timeline.copy', 'ctrl+c'],
    ['timeline.cut', 'ctrl+x'],
    ['timeline.paste', 'ctrl+v'],
    ['timeline.duplicate', 'ctrl+d'],
    ['timeline.selectAll', 'ctrl+a'],
    ['timeline.point.toggle', 'ctrl click'],
    ['timeline.point.range', 'shift click'],
    ['timeline.drag.copy', 'ctrl drag'],
    ['timeline.drag.lock', 'shift drag'],
  ],
};

function written(entry: AppKey): readonly string[] {
  return entry.kind === 'key'
    ? entry.chords
    : [[...entry.mods, entry.gesture].join(' ')];
}

describe('keys named in words', () => {
  it('names only keys the list still holds: a changed key changes these words', () => {
    const stale = Object.entries(NAMED_IN_WORDS).flatMap(([words, named]) =>
      named
        .filter(([id, chord]) => !written(APP_KEYS[id]).includes(chord))
        .map(([id, chord]) => `${words}: ${id} ${chord}`),
    );
    expect(stale).toEqual([]);
  });
});

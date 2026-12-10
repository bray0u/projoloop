import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  MAP_COLUMNS,
  RUN_COLUMNS,
  SCENE_COLUMNS,
  type ColumnLayout,
} from '../../domain/columns';
import { widthVariable } from './ColumnBorder';

const VIEWS = path.join(import.meta.dirname, '..', 'styles', 'views');
const CENTER = 'minmax(0, 1fr)';

function tracksOf(sheet: string, selector: string): string | undefined {
  const escaped = selector.replaceAll('.', '\\.');
  const rule = new RegExp(`^${escaped} \\{([^}]*)\\}`, 'm').exec(sheet);
  const tracks = /grid-template-columns:([^;]*);/.exec(rule?.[1] ?? '');
  return tracks?.[1]?.replace(/\s+/g, ' ').trim();
}

function expectedTracks(layout: ColumnLayout, folded = false): string {
  const side = (at: 'left' | 'right') =>
    layout.sides
      .filter((one) => one.at === at && !(folded && at === 'left'))
      .map((one) => `var(${widthVariable(one.column)})`);
  return [...side('left'), CENTER, ...side('right')].join(' ');
}

const GRIDS = [
  { sheet: 'scene-view.css', selector: '.scene-view', layout: SCENE_COLUMNS },
  {
    sheet: 'scene-view.css',
    selector: '.scene-view.folded',
    layout: SCENE_COLUMNS,
    folded: true,
  },
  { sheet: 'map.css', selector: '.map-view', layout: MAP_COLUMNS },
  { sheet: 'run.css', selector: '.run-view', layout: RUN_COLUMNS },
];

describe('side column widths', () => {
  it.each(GRIDS)(
    '$selector reads its side columns’ widths from columns.ts',
    ({ sheet, selector, layout, folded }) => {
      const text = readFileSync(path.join(VIEWS, sheet), 'utf8');
      expect(tracksOf(text, selector)).toBe(expectedTracks(layout, folded));
    },
  );

  it('reads the tracks of the rule named, its lines joined', () => {
    const sheet = [
      '.a-view {',
      '  display: grid;',
      '  grid-template-columns:',
      '    264px var(--b-width)',
      '    minmax(0, 1fr);',
      '}',
      '.a-view.folded {',
      '  grid-template-columns: minmax(0, 1fr);',
      '}',
    ].join('\n');
    expect(tracksOf(sheet, '.a-view')).toBe(
      '264px var(--b-width) minmax(0, 1fr)',
    );
    expect(tracksOf(sheet, '.a-view.folded')).toBe('minmax(0, 1fr)');
    expect(tracksOf(sheet, '.b-view')).toBeUndefined();
  });
});

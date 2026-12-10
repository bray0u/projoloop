import { describe, expect, it } from 'vitest';
import { fontChoices, fontOf, fontValue } from './text-fonts';

const arial = { from: 'installed', family: 'Arial' } as const;
const names = (...given: Parameters<typeof fontChoices>) =>
  fontChoices(...given).map((choice) => [choice.name, choice.apart ?? false]);

describe('the Font list of a Text source', () => {
  it('lists the app’s font first, then after a line each the added and installed ones', () => {
    expect(
      names(
        {
          revision: 0,
          installed: ['Arial', 'Verdana'],
          added: ['Bebas Neue.ttf'],
        },
        { from: 'app' },
      ),
    ).toEqual([
      ['Space Grotesk (app font)', false],
      ['Bebas Neue', true],
      ['Arial', true],
      ['Verdana', false],
    ]);
  });

  it('keeps a missing font in the list and says so', () => {
    const choices = fontChoices(
      { revision: 0, installed: ['Arial'], added: [] },
      { from: 'installed', family: 'Gone' },
    );
    expect(choices.map((choice) => choice.name)).toContain('Gone (missing)');
  });

  it('names the chosen font as saved while the list is unknown', () => {
    expect(
      names({ revision: 0, installed: undefined, added: undefined }, arial),
    ).toEqual([
      ['Space Grotesk (app font)', false],
      ['Arial', true],
    ]);
  });

  it('reads back the font each line stands for', () => {
    for (const font of [{ from: 'app' } as const, arial]) {
      expect(fontOf(fontValue(font))).toEqual(font);
    }
    expect(fontOf('added:A:B.ttf')).toEqual({ from: 'added', file: 'A:B.ttf' });
  });
});

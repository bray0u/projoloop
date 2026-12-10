import { describe, expect, it } from 'vitest';
import { localFonts } from '../renderer/media/font-library';

describe('the page’s stand-in for the computer', () => {
  it('lists made-up fonts, never the reader’s own', async () => {
    let asked = 0;
    Object.assign(window, {
      queryLocalFonts: () => {
        asked++;
        return Promise.resolve([{ family: 'The reader’s own' }]);
      },
    });
    await import('./install');
    const families = (await localFonts()?.())?.map((face) => face.family);
    expect(families).toEqual(['Arial', 'Georgia', 'Verdana']);
    expect(asked).toBe(0);
  });
});

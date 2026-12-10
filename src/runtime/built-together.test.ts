import { describe, expect, it } from 'vitest';
import { builtTogether } from './built-together';

describe('builtTogether', () => {
  it('starts every making before any is done, then hands each out in its place', async () => {
    const started: string[] = [];
    let finish: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const make = (name: string) => async () => {
      started.push(name);
      await gate;
      return `made ${name}`;
    };
    const building = builtTogether((ask) => ({
      first: ask(make('a')),
      inner: new Map([['second', ask(make('b'))]]),
      count: ask(() => Promise.resolve(3)),
    }));
    await Promise.resolve();
    expect(started).toEqual(['a', 'b']);
    finish();
    const built = await building;
    expect(built.first).toBe('made a');
    expect(built.inner.get('second')).toBe('made b');
    expect(built.count).toBe(3);
    expect(started).toEqual(['a', 'b']);
  });

  it.each([
    [1, 2],
    [2, 1],
  ])('refuses a build that asks %i parts, then %i', async (first, second) => {
    const counts = [first, second];
    let run = 0;
    await expect(
      builtTogether((ask) => {
        const count = counts[run++] ?? 0;
        return Array.from({ length: count }, () =>
          ask(() => Promise.resolve(0)),
        );
      }),
    ).rejects.toThrow(
      `build asked ${String(first)} parts, then ${String(second)}: it must ask the same both times.`,
    );
  });

  it('fails when one making fails', async () => {
    await expect(
      builtTogether((ask) => [
        ask(() => Promise.resolve(1)),
        ask(() => Promise.reject(new Error('bad shader'))),
      ]),
    ).rejects.toThrow('bad shader');
  });
});

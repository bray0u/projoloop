import { describe, expect, it } from 'vitest';
import { watchMissingRecents } from './missing-recents';

function setup() {
  let found: ReadonlySet<string> = new Set();
  let changes = 0;
  const watch = watchMissingRecents({
    missing: () => Promise.resolve(new Set(found)),
    changed: () => {
      changes += 1;
    },
  });
  return {
    watch,
    find: (folders: string[]) => {
      found = new Set(folders);
    },
    changes: () => changes,
  };
}

describe('the missing recent folders', () => {
  it('tells nothing while the same folders are missing, so an open menu stays open', async () => {
    const { watch, find, changes } = setup();
    await watch.look();
    expect(changes()).toBe(0);
    find(['A']);
    await watch.look();
    await watch.look();
    expect(changes()).toBe(1);
    expect([...watch.missing()]).toEqual(['A']);
  });

  it('tells once each time the missing folders change', async () => {
    const { watch, find, changes } = setup();
    find(['A', 'B']);
    await watch.look();
    find(['B']);
    await watch.look();
    expect(changes()).toBe(2);
    expect([...watch.missing()]).toEqual(['B']);
    find([]);
    await watch.look();
    expect(changes()).toBe(3);
    expect(watch.missing().size).toBe(0);
  });
});

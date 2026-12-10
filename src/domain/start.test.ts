import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  locateResultSchema,
  openedWhen,
  recentCardSchema,
  recentRequestSchema,
  reopenTarget,
  startStateSchema,
  type RecentCard,
  type StartState,
} from './start';

const card = (rest: Partial<RecentCard> = {}): RecentCard => ({
  folder: 'D:\\Shows\\Bidule',
  name: 'Bidule',
  openedAt: '2026-11-18T10:00:00.000Z',
  missing: false,
  picture: null,
  ...rest,
});

const state = (rest: Partial<StartState> = {}): StartState => ({
  recents: [card(), card({ folder: 'D:\\Shows\\Other', name: 'Other' })],
  stopped: null,
  startup: 'reopen',
  ...rest,
});

describe('the project to reopen at start', () => {
  it('is the newest recent project, when the user asked for it', () => {
    expect(reopenTarget(state())).toBe('D:\\Shows\\Bidule');
  });

  it('is none when the start screen was asked for', () => {
    expect(reopenTarget(state({ startup: 'start' }))).toBeUndefined();
  });

  it('is none after an unexpected stop', () => {
    expect(
      reopenTarget(
        state({ stopped: { folder: 'D:\\Shows\\Bidule', name: 'Bidule' } }),
      ),
    ).toBeUndefined();
  });

  it('is none when the newest one is missing, or there is none', () => {
    expect(
      reopenTarget(state({ recents: [card({ missing: true }), card()] })),
    ).toBeUndefined();
    expect(reopenTarget(state({ recents: [] }))).toBeUndefined();
  });
});

describe('when a project was last opened', () => {
  const now = new Date(2026, 10, 18, 15, 0);

  it('says today for the same calendar day', () => {
    expect(openedWhen(new Date(2026, 10, 18).toISOString(), now)).toEqual({
      kind: 'today',
    });
    expect(
      openedWhen(new Date(2026, 10, 18, 23, 59).toISOString(), now),
    ).toEqual({ kind: 'today' });
  });

  it('says yesterday for the day before, whatever the hour', () => {
    expect(
      openedWhen(new Date(2026, 10, 17, 23, 30).toISOString(), now),
    ).toEqual({ kind: 'yesterday' });
    expect(openedWhen(new Date(2026, 10, 17, 0, 5).toISOString(), now)).toEqual(
      { kind: 'yesterday' },
    );
  });

  describe('across a daylight saving change (Paris)', () => {
    beforeAll(() => {
      vi.stubEnv('TZ', 'Europe/Paris');
    });
    afterAll(() => {
      vi.unstubAllEnvs();
    });

    it('says yesterday after the 23-hour day', () => {
      const after = new Date(2026, 2, 30, 0, 30);
      expect(after.getTimezoneOffset()).toBe(-120);
      expect(
        openedWhen(new Date(2026, 2, 29, 10, 0).toISOString(), after),
      ).toEqual({ kind: 'yesterday' });
    });

    it('says yesterday late on the 25-hour day', () => {
      const late = new Date(2026, 9, 25, 23, 30);
      expect(
        openedWhen(new Date(2026, 9, 24, 10, 0).toISOString(), late),
      ).toEqual({ kind: 'yesterday' });
      expect(
        openedWhen(new Date(2026, 9, 23, 23, 0).toISOString(), late),
      ).toEqual({ kind: 'date', date: 'Oct 23' });
    });
  });

  it('gives the date before that, with the year when it is another one', () => {
    expect(
      openedWhen(new Date(2026, 10, 16, 23, 30).toISOString(), now),
    ).toEqual({ kind: 'date', date: 'Nov 16' });
    expect(openedWhen(new Date(2025, 2, 3, 12).toISOString(), now)).toEqual({
      kind: 'date',
      date: 'Mar 3, 2025',
    });
  });
});

describe('what crosses the bridge for the start screen', () => {
  it('takes a start state with its cards', () => {
    const full = state({
      recents: [card({ picture: new Uint8Array([1, 2, 3]) })],
      stopped: { folder: 'D:\\Shows\\Bidule', name: 'Bidule' },
    });
    expect(startStateSchema.parse(full)).toEqual(full);
  });

  it('refuses a picture too big to be a scene picture', () => {
    const limit = 512 * 1024;
    expect(
      recentCardSchema.safeParse(card({ picture: new Uint8Array(limit) }))
        .success,
    ).toBe(true);
    expect(
      recentCardSchema.safeParse(card({ picture: new Uint8Array(limit + 1) }))
        .success,
    ).toBe(false);
  });

  it('refuses an empty folder, an unknown key, and an unknown locate result', () => {
    expect(recentRequestSchema.safeParse({ folder: '' }).success).toBe(false);
    expect(recentRequestSchema.safeParse({ folder: 'D:\\A' }).success).toBe(
      true,
    );
    expect(
      recentRequestSchema.safeParse({ folder: 'D:\\A', more: 1 }).success,
    ).toBe(false);
    expect(locateResultSchema.safeParse('moved').success).toBe(false);
    expect(
      startStateSchema.safeParse(state({ startup: 'never' as 'start' }))
        .success,
    ).toBe(false);
  });
});

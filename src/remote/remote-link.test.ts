import { describe, expect, it } from 'vitest';
import { moveGapMs, type RemoteShow } from '../domain/remote';
import { MOUSE_SILENCE_MS } from '../renderer/run/remote-mouse';
import {
  createRemoteLink,
  MOVE_REPEAT_MS,
  type StreamEvents,
} from './remote-link';

const SHOW: RemoteShow = {
  name: 'Sample',
  onAir: true,
  blackout: false,
  held: false,
  auto: { id: 'auto', name: 'Auto', state: 'idle', note: '' },
  presets: [],
  arrangements: [],
  mice: [],
  padRate: 30,
};

const MOVE_GAP_MS = moveGapMs(SHOW.padRate);

function setup(token = 'key', fails = false) {
  const streams: { url: string; closed: boolean; events: StreamEvents }[] = [];
  const posts: {
    url: string;
    headers: Record<string, string>;
    body: string;
  }[] = [];
  const timers: { run: () => void; ms: number; stopped: boolean }[] = [];
  const link = createRemoteLink({
    token,
    open(url, events) {
      const stream = { url, closed: false, events };
      streams.push(stream);
      return () => {
        stream.closed = true;
      };
    },
    post(url, init) {
      posts.push({ url, headers: init.headers, body: init.body });
      return fails
        ? Promise.reject(new Error('down'))
        : Promise.resolve({ ok: true });
    },
    later(run, ms) {
      const timer = { run, ms, stopped: false };
      timers.push(timer);
      return () => {
        timer.stopped = true;
      };
    },
  });
  return {
    link,
    streams,
    posts,
    last: () => streams.at(-1)!,
    say: (show: unknown) => {
      streams.at(-1)!.events.message(JSON.stringify(show));
    },
    pass: (ms: number) => {
      for (const timer of timers.filter(
        (entry) => !entry.stopped && entry.ms === ms,
      )) {
        timer.stopped = true;
        timer.run();
      }
    },
    waitingFor: (ms: number) =>
      timers.filter((entry) => !entry.stopped && entry.ms === ms).length,
    elapse: () => {
      const timer = timers.findLast((entry) => !entry.stopped)!;
      timer.stopped = true;
      timer.run();
      return timer.ms;
    },
    waiting: () => timers.filter((entry) => !entry.stopped).length,
  };
}

describe('the phone page’s link', () => {
  it('opens the stream with the key and starts with nothing heard', () => {
    const { link, last } = setup();
    expect(last().url).toBe('/events?t=key');
    expect(link.getState()).toEqual({ show: undefined, connected: false });
  });

  it('with no key in the address, relies on the cookie', () => {
    const { link, last, say, posts } = setup('');
    expect(last().url).toBe('/events');
    say(SHOW);
    link.press({ kind: 'auto' });
    expect(posts[0]?.headers).toEqual({ 'content-type': 'application/json' });
  });

  it('shows what it hears: a show, or no project', () => {
    const { link, say } = setup();
    say(SHOW);
    expect(link.getState()).toEqual({ show: SHOW, connected: true });
    say(null);
    expect(link.getState()).toEqual({ show: null, connected: true });
  });

  it('drops what is not a show', () => {
    const { link, say, last } = setup();
    say({ name: 'x' });
    last().events.message('{');
    expect(link.getState()).toEqual({ show: undefined, connected: false });
  });

  it('sends a press with the key, only while connected', () => {
    const { link, say, posts } = setup();
    link.press({ kind: 'blackout' });
    expect(posts).toEqual([]);
    say(SHOW);
    link.press({ kind: 'recall', preset: 'p1' });
    expect(posts).toEqual([
      {
        url: '/press',
        headers: {
          'content-type': 'application/json',
          'x-projoloop-token': 'key',
        },
        body: '{"kind":"recall","preset":"p1"}',
      },
    ]);
  });

  it('on an error, keeps the show, says lost and opens again by itself', () => {
    const { link, say, last, streams, elapse } = setup();
    say(SHOW);
    const first = last();
    first.events.error();
    expect(link.getState()).toEqual({ show: SHOW, connected: false });
    expect(first.closed).toBe(true);
    expect(elapse()).toBe(2000);
    expect(streams).toHaveLength(2);
    say({ ...SHOW, blackout: true });
    expect(link.getState().connected).toBe(true);
  });

  it('reads silence as a lost link; a sign of life keeps it', () => {
    const { link, say, last, elapse, waiting } = setup();
    say(SHOW);
    last().events.alive();
    expect(waiting()).toBe(1);
    expect(elapse()).toBe(25_000);
    expect(link.getState().connected).toBe(false);
  });

  it('a press that does not get through says lost', async () => {
    const { link, say } = setup('key', true);
    say(SHOW);
    link.press({ kind: 'auto' });
    await Promise.resolve();
    await Promise.resolve();
    expect(link.getState().connected).toBe(false);
  });

  it('closes quietly while the link is lost', () => {
    const { link, last, waiting } = setup();
    last().events.error();
    expect(() => {
      link.close();
    }).not.toThrow();
    expect(waiting()).toBe(0);
  });

  it('closed, it stops for good', () => {
    const { link, last, streams, waiting } = setup();
    const stream = last();
    link.close();
    expect(stream.closed).toBe(true);
    expect(waiting()).toBe(0);
    stream.events.error();
    expect(streams).toHaveLength(1);
    expect(waiting()).toBe(0);
  });
});

describe('a finger on a pad, as the link sends it', () => {
  const at = (x: number, down = true) => ({
    kind: 'mouse' as const,
    source: 's1',
    x,
    y: 0.5,
    down,
  });
  const connected = () => {
    const made = setup();
    made.say(SHOW);
    return made;
  };
  const sent = (made: ReturnType<typeof setup>) =>
    made.posts.map(({ url, body }) => [
      url,
      (JSON.parse(body) as { x: number }).x,
      (JSON.parse(body) as { down: boolean }).down,
    ]);

  it('sends the first place at once, to the pad’s own address, with the key', () => {
    const made = connected();
    made.link.mouse(at(0.25));
    expect(sent(made)).toEqual([['/mouse', 0.25, true]]);
    expect(made.posts[0]!.headers['x-projoloop-token']).toBe('key');
  });

  it('holds what comes sooner than the gap, then sends the newest only', () => {
    const made = connected();
    made.link.mouse(at(0.1));
    made.link.mouse(at(0.2));
    made.link.mouse(at(0.3));
    expect(sent(made)).toHaveLength(1);
    made.pass(MOVE_GAP_MS);
    expect(sent(made)).toEqual([
      ['/mouse', 0.1, true],
      ['/mouse', 0.3, true],
    ]);
  });

  it('spaces its places by the pad rate the app sends, from the next place on', () => {
    const made = connected();
    expect(MOVE_GAP_MS).toBe(1000 / 30);
    made.say({ ...SHOW, padRate: 60 });
    made.link.mouse(at(0.1));
    made.link.mouse(at(0.2));
    made.pass(MOVE_GAP_MS);
    expect(sent(made)).toHaveLength(1);
    made.pass(1000 / 60);
    expect(sent(made)).toHaveLength(2);
  });

  it('sends the finger lifting, even inside the gap', () => {
    const made = connected();
    made.link.mouse(at(0.1));
    made.link.mouse(at(0.1, false));
    made.pass(MOVE_GAP_MS);
    expect(sent(made).at(-1)).toEqual(['/mouse', 0.1, false]);
    made.pass(MOVE_GAP_MS);
    expect(made.waitingFor(MOVE_REPEAT_MS - MOVE_GAP_MS)).toBe(0);
    expect(sent(made)).toHaveLength(2);
  });

  it('says a finger held still again twice a second, until it lifts', () => {
    const made = connected();
    made.link.mouse(at(0.1));
    made.pass(MOVE_GAP_MS);
    expect(sent(made)).toHaveLength(1);
    made.pass(MOVE_REPEAT_MS - MOVE_GAP_MS);
    expect(sent(made)).toEqual([
      ['/mouse', 0.1, true],
      ['/mouse', 0.1, true],
    ]);
    expect(MOVE_REPEAT_MS).toBe(500);
    made.pass(MOVE_GAP_MS);
    made.link.mouse(at(0.4));
    expect(sent(made)).toHaveLength(3);
    expect(made.waitingFor(MOVE_REPEAT_MS - MOVE_GAP_MS)).toBe(0);
  });

  it('says a held finger twice inside the silence that lifts it, so one lost message keeps it down', () => {
    expect(2 * MOVE_REPEAT_MS).toBeLessThan(MOUSE_SILENCE_MS);
  });

  it('sends nothing while the link is lost, and forgets the finger when it goes', () => {
    const made = setup();
    made.link.mouse(at(0.1));
    expect(made.posts).toEqual([]);
    made.say(SHOW);
    made.link.mouse(at(0.1));
    made.last().events.error();
    made.pass(MOVE_GAP_MS);
    made.pass(MOVE_REPEAT_MS - MOVE_GAP_MS);
    expect(made.posts).toHaveLength(1);
    expect(made.waitingFor(MOVE_GAP_MS)).toBe(0);
  });

  it('sends at once again when the link is back', () => {
    const made = connected();
    made.link.mouse(at(0.1));
    made.last().events.error();
    made.say(SHOW);
    made.link.mouse(at(0.3));
    expect(sent(made).map(([, x]) => x)).toEqual([0.1, 0.3]);
  });

  it('closed, it sends no more', () => {
    const made = connected();
    made.link.mouse(at(0.1));
    made.link.mouse(at(0.2));
    made.link.close();
    made.pass(MOVE_GAP_MS);
    expect(made.posts).toHaveLength(1);
  });
});

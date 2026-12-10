import http from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import {
  moveGapMs,
  movesAllowed,
  PAD_RATE_RANGE,
  type RemotePress,
  type RemoteSnapshot,
} from '../domain/remote';
import { createRemoteServer, type RemoteServer } from './remote-server';

const SHOW: RemoteSnapshot = {
  name: 'Sample',
  onAir: false,
  blackout: false,
  held: false,
  auto: { id: 'auto', name: 'Auto', state: 'idle', note: '' },
  presets: [],
  arrangements: [],
  mice: [],
  padRate: 30,
};

interface Answer {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: string;
}

function ask(
  port: number,
  options: {
    path: string;
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    host?: string;
  },
): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const request = http.request(
      {
        host: '127.0.0.1',
        port,
        path: options.path,
        method: options.method ?? 'GET',
        headers: {
          host: options.host ?? `127.0.0.1:${String(port)}`,
          ...options.headers,
        },
      },
      (response) => {
        let body = '';
        response.setEncoding('utf8');
        response.on('data', (chunk: string) => (body += chunk));
        response.on('end', () => {
          resolve({
            status: response.statusCode ?? 0,
            headers: response.headers,
            body,
          });
        });
      },
    );
    request.on('error', reject);
    request.end(options.body);
  });
}

function listen(port: number, token: string) {
  let received = '';
  let status = 0;
  const waiting: (() => void)[] = [];
  const request = http.get(
    { host: '127.0.0.1', port, path: `/events?t=${token}` },
    (response) => {
      status = response.statusCode ?? 0;
      response.setEncoding('utf8');
      response.on('data', (chunk: string) => {
        received += chunk;
        for (const wake of waiting.splice(0)) wake();
      });
      response.on('close', () => {
        for (const wake of waiting.splice(0)) wake();
      });
    },
  );
  request.on('error', () => undefined);
  return {
    status: () => status,
    received: () => received,
    next: () => new Promise<void>((resolve) => waiting.push(resolve)),
    close: () => {
      request.destroy();
    },
  };
}

const PLACE = { kind: 'mouse', source: 's1', x: 0.25, y: 0.75, down: true };

describe('the Remote server', () => {
  let server: RemoteServer | undefined;
  const presses: RemotePress[] = [];
  const counts: number[] = [];
  let time = 0;

  async function start(extra: { port?: number } = {}) {
    presses.length = 0;
    counts.length = 0;
    time = 0;
    server = createRemoteServer({
      page: '<!doctype html><title>Remote</title>',
      bind: '127.0.0.1',
      port: extra.port ?? 0,
      hosts: () => ['127.0.0.1'],
      press: (press) => presses.push(press),
      onPhones: (count) => counts.push(count),
      now: () => time,
    });
    const port = await server.start();
    return { port, token: server.token() };
  }

  const press = (
    port: number,
    token: string,
    body: unknown = { kind: 'auto' },
  ) =>
    ask(port, {
      path: '/press',
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-projoloop-token': token,
      },
      body: JSON.stringify(body),
    });

  afterEach(async () => {
    await server?.stop();
    server = undefined;
  });

  it('serves the page to a request with the token, never kept by the phone', async () => {
    const { port, token } = await start();
    const answer = await ask(port, { path: `/?t=${token}` });
    expect(answer.status).toBe(200);
    expect(answer.body).toContain('<title>Remote</title>');
    expect(answer.headers['content-type']).toContain('text/html');
    expect(answer.headers['cache-control']).toBe('no-store');
    expect(answer.headers['referrer-policy']).toBe('no-referrer');
    expect(answer.headers['content-security-policy']).toContain(
      "default-src 'none'",
    );
  });

  it('opens again for a reloaded page, by the cookie its first load left', async () => {
    const { port, token } = await start();
    const first = await ask(port, { path: `/?t=${token}` });
    const cookie = String(first.headers['set-cookie']?.[0]);
    expect(cookie).toBe(
      `projoloop-remote=${token}; Path=/; HttpOnly; SameSite=Strict`,
    );
    const pair = cookie.split(';')[0] ?? '';
    const again = await ask(port, {
      path: '/',
      headers: { cookie: `other=1; ${pair}` },
    });
    expect(again.status).toBe(200);
    const stale = await ask(port, {
      path: '/',
      headers: { cookie: 'projoloop-remote=old' },
    });
    expect(stale.status).toBe(403);
    server?.renew();
    const renewed = await ask(port, { path: '/', headers: { cookie: pair } });
    expect(renewed.status).toBe(403);
  });

  it('answers nothing without the token, with a wrong one, or an empty one', async () => {
    const { port, token } = await start();
    for (const path of ['/', '/?t=', '/?t=wrong', `/?t=${token}x`, '/events']) {
      const answer = await ask(port, { path });
      expect([path, answer.status, answer.body]).toEqual([path, 403, '']);
    }
    const noHeader = await ask(port, {
      path: '/press',
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"kind":"auto"}',
    });
    expect(noHeader.status).toBe(403);
    expect(presses).toEqual([]);
  });

  it('answers only when called by its own address', async () => {
    const { port, token } = await start();
    for (const host of [
      'evil.example',
      `evil.example:${String(port)}`,
      '127.0.0.1:1',
    ]) {
      const answer = await ask(port, { path: `/?t=${token}`, host });
      expect([host, answer.status, answer.body]).toEqual([host, 403, '']);
    }
  });

  it('serves nothing but its page, its stream and presses', async () => {
    const { port, token } = await start();
    for (const path of ['/project.json', '/../package.json', '/media/a.png']) {
      const answer = await ask(port, { path: `${path}?t=${token}` });
      expect([path, answer.status]).toEqual([path, 404]);
    }
    const put = await ask(port, { path: `/?t=${token}`, method: 'PUT' });
    expect(put.status).toBe(404);
  });

  it('hands a valid press over and refuses any other', async () => {
    const { port, token } = await start();
    expect(
      (await press(port, token, { kind: 'recall', preset: 'p1' })).status,
    ).toBe(204);
    expect((await press(port, token, { kind: 'release' })).status).toBe(204);
    expect(presses).toEqual([
      { kind: 'recall', preset: 'p1' },
      { kind: 'release' },
    ]);
    time = 5000;
    for (const body of [
      { kind: 'on-air' },
      { kind: 'playback', source: 's', action: 'toggle' },
      { kind: 'recall' },
      { kind: 'auto', extra: 1 },
    ]) {
      expect((await press(port, token, body)).status).toBe(400);
      time += 5000;
    }
    const notJson = await ask(port, {
      path: '/press',
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-projoloop-token': token,
      },
      body: '{',
    });
    expect(notJson.status).toBe(400);
    expect(presses).toHaveLength(2);
  });

  it('refuses a press sent as a form or from another page', async () => {
    const { port, token } = await start();
    const form = await ask(port, {
      path: '/press',
      method: 'POST',
      headers: { 'content-type': 'text/plain', 'x-projoloop-token': token },
      body: '{"kind":"auto"}',
    });
    expect(form.status).toBe(415);
    const foreign = await ask(port, {
      path: '/press',
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-projoloop-token': token,
        origin: 'http://evil.example',
      },
      body: '{"kind":"auto"}',
    });
    expect(foreign.status).toBe(403);
    const own = await ask(port, {
      path: '/press',
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-projoloop-token': token,
        origin: `http://127.0.0.1:${String(port)}`,
      },
      body: '{"kind":"auto"}',
    });
    expect(own.status).toBe(204);
    expect(presses).toEqual([{ kind: 'auto' }]);
  });

  it('refuses a press too long to be one', async () => {
    const { port, token } = await start();
    const answer = await press(port, token, {
      kind: 'recall',
      preset: 'x'.repeat(2000),
    });
    expect(answer.status).toBe(413);
    expect(presses).toEqual([]);
  });

  it('takes a press of the longest size, and not one byte more', async () => {
    const { port, token } = await start();
    const sized = (bytes: number) =>
      ask(port, {
        path: '/press',
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-projoloop-token': token,
        },
        body: '{"kind":"auto"}'.padEnd(bytes, ' '),
      });
    expect((await sized(1024)).status).toBe(204);
    expect((await sized(1025)).status).toBe(413);
    expect(presses).toHaveLength(1);
  });

  it('refuses a press that names no content type', async () => {
    const { port, token } = await start();
    const answer = await ask(port, {
      path: '/press',
      method: 'POST',
      headers: { 'x-projoloop-token': token },
      body: '{"kind":"auto"}',
    });
    expect(answer.status).toBe(415);
    expect(presses).toEqual([]);
  });

  const move = (port: number, token: string, body: unknown = PLACE) =>
    ask(port, {
      path: '/mouse',
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-projoloop-token': token,
      },
      body: JSON.stringify(body),
    });

  it('hands a pad’s finger over, and refuses a place outside the picture', async () => {
    const { port, token } = await start();
    expect((await move(port, token)).status).toBe(204);
    expect(presses).toEqual([PLACE]);
    for (const body of [
      { ...PLACE, x: 1.01 },
      { ...PLACE, y: -0.01 },
      { ...PLACE, source: '' },
      { ...PLACE, down: 1 },
      { ...PLACE, extra: 1 },
      { kind: 'auto' },
    ]) {
      expect((await move(port, token, body)).status).toBe(400);
    }
    expect(presses).toHaveLength(1);
  });

  it('takes a press only as a press, never a finger there', async () => {
    const { port, token } = await start();
    expect((await press(port, token, PLACE)).status).toBe(400);
    expect(presses).toEqual([]);
  });

  const moves = async (port: number, token: string, count: number) => {
    const statuses: number[] = [];
    for (let index = 0; index < count; index += 1) {
      statuses.push((await move(port, token)).status);
    }
    return statuses.filter((status) => status === 204).length;
  };

  it('lets the default pad rate through before any show, with its headroom', async () => {
    const { port, token } = await start();
    expect(await moves(port, token, 40)).toBe(36);
  });

  it('follows the pad rate of the newest show at once', async () => {
    const { port, token } = await start();
    server?.show({ ...SHOW, padRate: 10 });
    expect(await moves(port, token, 13)).toBe(12);
    server?.show({ ...SHOW, padRate: 60 });
    expect(await moves(port, token, 80)).toBe(72 - 12);
  });

  it('lets its places through counted apart from the presses', async () => {
    const { port, token } = await start();
    server?.show({ ...SHOW, padRate: 10 });
    expect(await moves(port, token, 13)).toBe(12);
    expect((await press(port, token)).status).toBe(204);
    for (let index = 0; index < 5; index += 1) await press(port, token);
    time = 1000;
    expect((await move(port, token)).status).toBe(204);
    expect((await move(port, token, { ...PLACE, down: false })).status).toBe(
      204,
    );
  });

  it('counts a press for one second, to the millisecond', async () => {
    const { port, token } = await start();
    for (let index = 0; index < 5; index += 1) await press(port, token);
    time = 999;
    expect((await press(port, token)).status).toBe(429);
    time = 1000;
    expect((await press(port, token)).status).toBe(204);
  });

  it('drops the presses past five in a second, then takes them again', async () => {
    const { port, token } = await start();
    const statuses: number[] = [];
    for (let index = 0; index < 7; index += 1) {
      statuses.push((await press(port, token)).status);
      time += 100;
    }
    expect(statuses).toEqual([204, 204, 204, 204, 204, 429, 429]);
    expect(presses).toHaveLength(5);
    time = 1001;
    expect((await press(port, token)).status).toBe(204);
  });

  it('sends the show on connect and each time it changes', async () => {
    const { port, token } = await start();
    server?.show(SHOW);
    const stream = listen(port, token);
    await stream.next();
    expect(stream.status()).toBe(200);
    expect(stream.received()).toBe(`data: ${JSON.stringify(SHOW)}\n\n`);
    const next = { ...SHOW, blackout: true };
    server?.show(next);
    await stream.next();
    expect(stream.received()).toContain(`data: ${JSON.stringify(next)}\n\n`);
    stream.close();
  });

  it('tells a phone that no project is open', async () => {
    const { port, token } = await start();
    const stream = listen(port, token);
    await stream.next();
    expect(stream.received()).toBe('data: null\n\n');
    stream.close();
  });

  it('counts the phones connected, one per device', async () => {
    const { port, token } = await start();
    const first = listen(port, token);
    await first.next();
    const second = listen(port, token);
    await second.next();
    expect(server?.phones()).toBe(1);
    expect(counts).toEqual([1]);
    first.close();
    second.close();
    await expect.poll(() => server?.phones()).toBe(0);
    expect(counts).toEqual([1, 0]);
  });

  it('sends a sign of life on the stream', async () => {
    const { port, token } = await start();
    const stream = listen(port, token);
    await stream.next();
    server?.beat();
    await stream.next();
    expect(stream.received()).toContain('event: alive\ndata: \n\n');
    stream.close();
  });

  it('a new key closes every stream and locks the old key out', async () => {
    const { port, token } = await start();
    const stream = listen(port, token);
    await stream.next();
    server?.renew();
    await stream.next();
    await expect.poll(() => server?.phones()).toBe(0);
    expect(server?.token()).not.toBe(token);
    expect((await ask(port, { path: `/?t=${token}` })).status).toBe(403);
    expect(
      (await ask(port, { path: `/?t=${server?.token() ?? ''}` })).status,
    ).toBe(200);
  });

  it('makes a long key, new each time', async () => {
    await start();
    const first = server?.token() ?? '';
    await server?.stop();
    await start();
    expect(first).toMatch(/^[\w-]{22}$/);
    expect(server?.token()).not.toBe(first);
  });

  it('takes the next port when its own is taken', async () => {
    const other = http.createServer();
    await new Promise<void>((resolve) => other.listen(0, '127.0.0.1', resolve));
    const taken = (other.address() as { port: number }).port;
    try {
      const { port } = await start({ port: taken });
      expect(port).toBeGreaterThan(taken);
      expect(server?.port()).toBe(port);
    } finally {
      other.close();
    }
  });

  it('stopped, nothing listens', async () => {
    const { port, token } = await start();
    const stream = listen(port, token);
    await stream.next();
    await server?.stop();
    expect(server?.port()).toBeUndefined();
    await expect(ask(port, { path: `/?t=${token}` })).rejects.toThrow();
  });

  it('without its page, never listens', async () => {
    const pageless = createRemoteServer({
      page: undefined,
      bind: '127.0.0.1',
      port: 0,
      hosts: () => ['127.0.0.1'],
      press: () => undefined,
      onPhones: () => undefined,
    });
    await expect(pageless.start()).rejects.toThrow('No phone page.');
    expect(pageless.port()).toBeUndefined();
  });
});

describe('a finger on a pad', () => {
  it('sends its place less often than the server lets through, at every rate', () => {
    for (let rate = PAD_RATE_RANGE.min; rate <= PAD_RATE_RANGE.max; rate += 1) {
      expect(1000 / moveGapMs(rate)).toBeLessThan(movesAllowed(rate));
    }
  });
});

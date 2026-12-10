import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import http, {
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import type { z } from 'zod';
import {
  REMOTE_ALIVE_EVENT,
  REMOTE_ALIVE_EVERY_MS,
  REMOTE_PATHS,
  REMOTE_TOKEN_COOKIE,
  REMOTE_TOKEN_HEADER,
  REMOTE_TOKEN_PARAM,
  movesAllowed,
  padRateOf,
  readJson,
  remoteActionSchema,
  remoteMoveSchema,
  type RemotePress,
  type RemoteSnapshot,
} from '../domain/remote';

const PORT_TRIES = 10;
const MAX_PRESS_BYTES = 1024;
const PRESSES_A_SECOND = 5;
const A_SECOND = 1000;

const PAGE_HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'content-security-policy':
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; " +
    "font-src data:; img-src data:; connect-src 'self'; base-uri 'none'; " +
    "form-action 'none'; frame-ancestors 'none'",
};

export interface RemoteServerOptions {
  page: string | undefined;
  port: number;
  bind: string;
  hosts: () => readonly string[];
  press: (press: RemotePress) => void;
  onPhones: (count: number) => void;
  now?: () => number;
}

export interface RemoteServer {
  start(): Promise<number>;
  stop(): Promise<void>;
  port(): number | undefined;
  token(): string;
  renew(): void;
  show(snapshot: RemoteSnapshot): void;
  phones(): number;
  beat(): void;
}

const newToken = () => randomBytes(16).toString('base64url');

const digest = (value: string) => createHash('sha256').update(value).digest();

function listenOn(server: Server, port: number, bind: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const failed = (error: Error) => {
      server.off('listening', listening);
      reject(error);
    };
    const listening = () => {
      server.off('error', failed);
      resolve();
    };
    server.once('error', failed);
    server.once('listening', listening);
    server.listen(port, bind);
  });
}

async function listenNear(
  server: Server,
  port: number,
  bind: string,
): Promise<void> {
  for (let tried = 0; ; tried += 1) {
    try {
      await listenOn(server, port + tried, bind);
      return;
    } catch (error) {
      const taken = (error as NodeJS.ErrnoException).code === 'EADDRINUSE';
      if (!taken || tried >= PORT_TRIES) throw error;
    }
  }
}

function bodyOf(request: IncomingMessage): Promise<string | undefined> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    request.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size <= MAX_PRESS_BYTES) chunks.push(chunk);
    });
    request.on('end', () => {
      resolve(
        size > MAX_PRESS_BYTES
          ? undefined
          : Buffer.concat(chunks).toString('utf8'),
      );
    });
    request.on('error', () => {
      resolve(undefined);
    });
  });
}

function createLimit(now: () => number, rate: () => number) {
  const taken = new Map<string, number[]>();
  return (device: string): boolean => {
    const since = now() - A_SECOND;
    const recent = (taken.get(device) ?? []).filter((at) => at > since);
    const allowed = recent.length < rate();
    if (allowed) recent.push(now());
    taken.set(device, recent);
    return allowed;
  };
}

function tokenOf(request: IncomingMessage, url: URL): string | undefined {
  const header = request.headers[REMOTE_TOKEN_HEADER];
  if (typeof header === 'string') return header;
  const asked = url.searchParams.get(REMOTE_TOKEN_PARAM);
  if (asked !== null) return asked;
  return (request.headers.cookie ?? '')
    .split(';')
    .map((pair) => pair.trim().split('='))
    .find(([name]) => name === REMOTE_TOKEN_COOKIE)?.[1];
}

function end(response: ServerResponse, status: number): void {
  response.writeHead(status, { 'cache-control': 'no-store' }).end();
}

function refusal(
  request: IncomingMessage,
  allowed: (device: string) => boolean,
): number | undefined {
  const { origin, host } = request.headers;
  if (!request.headers['content-type']?.startsWith('application/json')) {
    return 415;
  }
  if (origin !== undefined && origin !== `http://${host ?? ''}`) return 403;
  if (!allowed(request.socket.remoteAddress ?? '')) return 429;
  return undefined;
}

async function pressStatus<Press extends RemotePress>(
  request: IncomingMessage,
  allowed: (device: string) => boolean,
  schema: z.ZodType<Press>,
  press: (press: Press) => void,
): Promise<number> {
  const refused = refusal(request, allowed);
  if (refused !== undefined) return refused;
  const body = await bodyOf(request);
  if (body === undefined) return 413;
  const asked = readJson(schema, body);
  if (!asked) return 400;
  press(asked);
  return 204;
}

function portOf(server: Server | undefined): number | undefined {
  const address = server?.address();
  return address && typeof address === 'object' ? address.port : undefined;
}

type Answer = (request: IncomingMessage, response: ServerResponse) => void;
type Route = 'page' | 'events' | 'press' | 'mouse';

const ROUTES: ReadonlyMap<string, Route> = new Map([
  ['GET /', 'page'],
  [`GET ${REMOTE_PATHS.events}`, 'events'],
  [`POST ${REMOTE_PATHS.press}`, 'press'],
  [`POST ${REMOTE_PATHS.mouse}`, 'mouse'],
]);

const urlOf = (request: IncomingMessage) =>
  new URL(request.url ?? '/', 'http://remote');

const routeOf = (request: IncomingMessage, url: URL) =>
  ROUTES.get(`${request.method ?? ''} ${url.pathname}`);

const ownHost = (
  request: IncomingMessage,
  hosts: readonly string[],
  port: number | undefined,
) => hosts.some((host) => request.headers.host === `${host}:${String(port)}`);

const sameToken = (given: string | undefined, token: string) =>
  given !== undefined && timingSafeEqual(digest(given), digest(token));

const dataOf = (snapshot: RemoteSnapshot) =>
  `data: ${JSON.stringify(snapshot)}\n\n`;

function createStreams(onPhones: (count: number) => void) {
  const open = new Map<ServerResponse, string>();
  let counted = 0;
  const phones = () => new Set(open.values()).size;
  const recount = () => {
    const count = phones();
    if (count === counted) return;
    counted = count;
    onPhones(count);
  };
  return {
    phones,
    open(request: IncomingMessage, response: ServerResponse, first: string) {
      response.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      });
      response.write(first);
      open.set(response, request.socket.remoteAddress ?? '');
      recount();
      response.on('close', () => {
        open.delete(response);
        recount();
      });
    },
    write(text: string) {
      for (const stream of open.keys()) stream.write(text);
    },
    close() {
      for (const stream of [...open.keys()]) stream.end();
      open.clear();
      recount();
    },
  };
}

export function createRemoteServer(options: RemoteServerOptions): RemoteServer {
  const now = options.now ?? (() => performance.now());
  let server: Server | undefined;
  let token = newToken();
  let shown: RemoteSnapshot = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  const pressRate = () => PRESSES_A_SECOND;
  const moveRate = () => movesAllowed(padRateOf(shown));
  let allowed = createLimit(now, pressRate);
  let moved = createLimit(now, moveRate);
  const streams = createStreams(options.onPhones);

  const port = () => portOf(server);
  const routes: Record<Route, Answer> = {
    page(_request, response) {
      response
        .writeHead(200, {
          ...PAGE_HEADERS,
          'set-cookie': `${REMOTE_TOKEN_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict`,
        })
        .end(options.page);
    },
    events(request, response) {
      streams.open(request, response, dataOf(shown));
    },
    press(request, response) {
      void pressStatus(
        request,
        (device) => allowed(device),
        remoteActionSchema,
        options.press,
      ).then((status) => {
        end(response, status);
      });
    },
    mouse(request, response) {
      void pressStatus(
        request,
        (device) => moved(device),
        remoteMoveSchema,
        options.press,
      ).then((status) => {
        end(response, status);
      });
    },
  };

  const answer: Answer = (request, response) => {
    const url = urlOf(request);
    const own = ownHost(request, options.hosts(), port());
    if (!own || !sameToken(tokenOf(request, url), token)) {
      end(response, 403);
      return;
    }
    const route = routeOf(request, url);
    if (route) routes[route](request, response);
    else end(response, 404);
  };

  const beat = () => {
    streams.write(`event: ${REMOTE_ALIVE_EVENT}\ndata: \n\n`);
  };

  return {
    async start() {
      if (options.page === undefined) throw new Error('No phone page.');
      token = newToken();
      allowed = createLimit(now, pressRate);
      moved = createLimit(now, moveRate);
      const made = http.createServer(answer);
      await listenNear(made, options.port, options.bind);
      server = made;
      timer = setInterval(beat, REMOTE_ALIVE_EVERY_MS);
      timer.unref();
      return port() ?? 0;
    },
    async stop() {
      const open = server;
      if (!open) return;
      server = undefined;
      clearInterval(timer);
      streams.close();
      await new Promise<void>((resolve) => {
        open.close(() => {
          resolve();
        });
        open.closeAllConnections();
      });
    },
    port,
    token: () => token,
    renew() {
      token = newToken();
      streams.close();
    },
    show(snapshot) {
      shown = snapshot;
      streams.write(dataOf(snapshot));
    },
    phones: streams.phones,
    beat,
  };
}

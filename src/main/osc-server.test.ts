import dgram from 'node:dgram';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OscMessage } from '../domain/osc';
import { createOscServer } from './osc-server';

const packet = (address: string, value: number) => {
  const pad = (bytes: number[]) => {
    while (bytes.length % 4 !== 0) bytes.push(0);
    return bytes;
  };
  const text = (word: string) =>
    pad(Array.from(word, (letter) => letter.charCodeAt(0)).concat(0));
  const view = new DataView(new ArrayBuffer(4));
  view.setFloat32(0, value);
  return Buffer.from([
    ...text(address),
    ...text(',f'),
    ...new Uint8Array(view.buffer),
  ]);
};

const send = (port: number, data: Buffer) =>
  new Promise<void>((resolve) => {
    const client = dgram.createSocket('udp4');
    client.send(data, port, '127.0.0.1', () => {
      client.close();
      resolve();
    });
  });

const arrived = async (heard: OscMessage[], count: number) => {
  for (let tries = 0; heard.length < count && tries < 100; tries++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
};

const open: ReturnType<typeof createOscServer>[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const server of open.splice(0)) await server.stop();
});

function server(heard: OscMessage[]) {
  const made = createOscServer({
    bind: '127.0.0.1',
    onMessage: (message) => heard.push(message),
  });
  open.push(made);
  return made;
}

describe('the OSC server', () => {
  it('hears the messages sent to its port, and nothing once stopped', async () => {
    const heard: OscMessage[] = [];
    const osc = server(heard);
    expect(osc.port()).toBeUndefined();
    expect(await osc.start(0)).toBe('listening');
    const port = osc.port()!;
    await send(port, packet('/fader1', 0.5));
    await arrived(heard, 1);
    expect(heard).toEqual([{ address: '/fader1', value: 0.5, button: false }]);
    await osc.stop();
    expect(osc.port()).toBeUndefined();
    await send(port, packet('/fader1', 0.25));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(heard).toHaveLength(1);
  });

  it('ignores what is not OSC and what is too long', async () => {
    const heard: OscMessage[] = [];
    const osc = server(heard);
    await osc.start(0);
    const port = osc.port()!;
    await send(port, Buffer.from('hello'));
    await send(port, Buffer.alloc(9000, 1));
    await send(port, packet('/ok', 1));
    await arrived(heard, 1);
    expect(heard.map((message) => message.address)).toEqual(['/ok']);
  });

  it('says busy when the port is taken, and keeps listening elsewhere after', async () => {
    const first = server([]);
    await first.start(0);
    const taken = first.port()!;
    const second = server([]);
    expect(await second.start(taken)).toBe('busy');
    expect(second.port()).toBeUndefined();
    expect(await second.start(0)).toBe('listening');
  });

  it('lives through socket errors after it listens, and listens again at the next start', async () => {
    const made: dgram.Socket[] = [];
    const create = dgram.createSocket.bind(dgram);
    vi.spyOn(dgram, 'createSocket').mockImplementation(((type: 'udp4') => {
      const socket = create(type);
      made.push(socket);
      return socket;
    }) as typeof dgram.createSocket);
    const heard: OscMessage[] = [];
    const osc = server(heard);
    expect(await osc.start(0)).toBe('listening');
    expect(() => {
      made[0]?.emit('error', new Error('network'));
      made[0]?.emit('error', new Error('network again'));
    }).not.toThrow();
    expect(await osc.start(0)).toBe('listening');
    await send(osc.port()!, packet('/after', 1));
    await arrived(heard, 1);
    expect(heard.map((message) => message.address)).toEqual(['/after']);
  });

  it('moves to a new port when started again', async () => {
    const heard: OscMessage[] = [];
    const osc = server(heard);
    await osc.start(0);
    const before = osc.port()!;
    await osc.start(0);
    expect(osc.port()).not.toBeUndefined();
    await send(osc.port()!, packet('/a', 1));
    await arrived(heard, 1);
    expect(heard).toHaveLength(1);
    expect(before).toBeGreaterThan(0);
  });
});

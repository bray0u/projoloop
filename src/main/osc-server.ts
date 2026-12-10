import dgram from 'node:dgram';
import { readOsc } from '../domain/osc-reader';
import type { OscMessage } from '../domain/osc';

const MAX_PACKET_BYTES = 8192;

export function createOscServer(options: {
  bind: string;
  onMessage: (message: OscMessage) => void;
}) {
  let socket: dgram.Socket | undefined;

  const stop = async (): Promise<void> => {
    const closing = socket;
    socket = undefined;
    if (closing) await new Promise<void>((done) => closing.close(done));
  };

  return {
    port: () => socket?.address().port,
    async start(port: number): Promise<'listening' | 'busy'> {
      await stop();
      const next = dgram.createSocket('udp4');
      next.on('message', (data) => {
        if (data.length > MAX_PACKET_BYTES) return;
        for (const message of readOsc(data)) options.onMessage(message);
      });
      const bound = await new Promise<boolean>((done) => {
        next.once('error', () => {
          done(false);
        });
        next.bind(port, options.bind, () => {
          done(true);
        });
      });
      if (!bound) {
        next.close();
        return 'busy';
      }
      next.on('error', () => undefined);
      socket = next;
      return 'listening';
    },
    stop,
  };
}

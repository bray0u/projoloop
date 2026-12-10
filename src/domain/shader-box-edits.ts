import {
  BUFFER_IDS,
  codeLength,
  NO_CHANNEL,
  noChannels,
  SHADER_BUFFERS_MAX,
  SHADER_CODE_MAX,
  type BufferId,
  type ChannelPick,
  type ChannelPicks,
  type ShaderBoxes,
  type ShaderBoxId,
} from './definitions/shader';
import { channelsRead, imageInputs } from './shader-code';

export const BUFFER_STARTER = `void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  fragColor = vec4(0.0);
}
`;

const bufferAt = (id: ShaderBoxId): number =>
  BUFFER_IDS.indexOf(id as BufferId);

export function boxIds({ buffers }: ShaderBoxes): ShaderBoxId[] {
  return ['image', 'common', ...BUFFER_IDS.slice(0, buffers.length)];
}

export function boxCode(boxes: ShaderBoxes, id: ShaderBoxId): string {
  if (id === 'image') return boxes.code;
  if (id === 'common') return boxes.common;
  return boxes.buffers[bufferAt(id)]?.code ?? '';
}

function withBufferAt(
  boxes: ShaderBoxes,
  id: ShaderBoxId,
  change: (
    buffer: ShaderBoxes['buffers'][number],
  ) => Partial<ShaderBoxes['buffers'][number]>,
): ShaderBoxes {
  const at = bufferAt(id);
  if (!boxes.buffers[at]) return boxes;
  return {
    ...boxes,
    buffers: boxes.buffers.map((buffer, index) =>
      index === at ? { ...buffer, ...change(buffer) } : buffer,
    ),
  };
}

export function withBoxCode(
  boxes: ShaderBoxes,
  id: ShaderBoxId,
  code: string,
): ShaderBoxes {
  if (id === 'image') return { ...boxes, code };
  if (id === 'common') return { ...boxes, common: code };
  return withBufferAt(boxes, id, () => ({ code }));
}

export const canAddBuffer = ({ buffers }: ShaderBoxes): boolean =>
  buffers.length < SHADER_BUFFERS_MAX;

export function withBuffer(boxes: ShaderBoxes): ShaderBoxes {
  if (!canAddBuffer(boxes)) return boxes;
  return {
    ...boxes,
    buffers: [
      ...boxes.buffers,
      { code: BUFFER_STARTER, channels: noChannels() },
    ],
  };
}

export const lastBuffer = ({ buffers }: ShaderBoxes): BufferId | undefined =>
  BUFFER_IDS[buffers.length - 1];

export function withoutLastBuffer(boxes: ShaderBoxes): ShaderBoxes {
  const gone = lastBuffer(boxes);
  if (gone === undefined) return boxes;
  const kept = (channels: ChannelPicks): ChannelPicks =>
    channels.map((pick) =>
      pick.from === gone ? NO_CHANNEL : pick,
    ) as ChannelPicks;
  return {
    ...boxes,
    buffers: boxes.buffers
      .slice(0, -1)
      .map((buffer) => ({ ...buffer, channels: kept(buffer.channels) })),
    channels: kept(boxes.channels),
  };
}

export function boxChannels(
  boxes: ShaderBoxes,
  id: ShaderBoxId,
): ChannelPicks | undefined {
  if (id === 'image') return boxes.channels;
  return boxes.buffers[bufferAt(id)]?.channels;
}

export function withChannel(
  boxes: ShaderBoxes,
  id: ShaderBoxId,
  channel: number,
  pick: ChannelPick,
): ShaderBoxes {
  const set = (channels: ChannelPicks): ChannelPicks =>
    channels.map((known, at) =>
      at === channel ? pick : known,
    ) as ChannelPicks;
  if (id === 'image') return { ...boxes, channels: set(boxes.channels) };
  return withBufferAt(boxes, id, (buffer) => ({
    channels: set(buffer.channels),
  }));
}

export function shownChannels(boxes: ShaderBoxes, id: ShaderBoxId): number[] {
  const picks = boxChannels(boxes, id);
  if (!picks) return [];
  const images = id === 'image' ? imageInputs(boxes.code) : [];
  const read = new Set([
    ...channelsRead(boxCode(boxes, id), boxes.common),
    ...images.keys(),
  ]);
  return [0, 1, 2, 3].filter(
    (channel) => read.has(channel) || picks[channel]?.from !== 'none',
  );
}

export function channelNames(boxes: ShaderBoxes, id: ShaderBoxId): string[] {
  const images = id === 'image' ? imageInputs(boxes.code) : [];
  return [0, 1, 2, 3].map(
    (channel) => images[channel] ?? `iChannel${String(channel)}`,
  );
}

export const severalBoxes = (boxes: ShaderBoxes): boolean =>
  boxIds(boxes).filter((id) => boxCode(boxes, id) !== '').length > 1;

export function roomFor(boxes: ShaderBoxes, id: ShaderBoxId): number {
  return SHADER_CODE_MAX - codeLength(boxes) + boxCode(boxes, id).length;
}

const told = ({ code, common, buffers, channels }: ShaderBoxes): string =>
  JSON.stringify([code, common, buffers, channels]);

export const sameBoxes = (a: ShaderBoxes, b: ShaderBoxes): boolean =>
  told(a) === told(b);

export const boxesKey = told;

import { describe, expect, it } from 'vitest';
import {
  channelFor,
  NO_CHANNEL,
  noChannels,
  SHADER_CODE_MAX,
  type ShaderBoxes,
} from './definitions/shader';
import {
  BUFFER_STARTER,
  boxChannels,
  boxCode,
  boxIds,
  channelNames,
  canAddBuffer,
  lastBuffer,
  roomFor,
  sameBoxes,
  severalBoxes,
  shownChannels,
  withBuffer,
  withBoxCode,
  withChannel,
  withoutLastBuffer,
} from './shader-box-edits';
import { readShader } from './shader-code';

const boxes = (changes: Partial<ShaderBoxes> = {}): ShaderBoxes => ({
  code: 'main',
  common: '',
  buffers: [],
  channels: noChannels(),
  ...changes,
});

const buffer = (code: string) => ({ code, channels: noChannels() });

describe('the code boxes of a pasted shader (227)', () => {
  it('lists the main code, Common, then each buffer', () => {
    expect(boxIds(boxes())).toEqual(['image', 'common']);
    expect(boxIds(boxes({ buffers: [buffer('a'), buffer('b')] }))).toEqual([
      'image',
      'common',
      'buffer-a',
      'buffer-b',
    ]);
  });

  it('reads and changes one box, leaving the others', () => {
    const given = boxes({ common: 'shared', buffers: [buffer('a')] });
    expect(boxCode(given, 'image')).toBe('main');
    expect(boxCode(given, 'common')).toBe('shared');
    expect(boxCode(given, 'buffer-a')).toBe('a');
    expect(boxCode(given, 'buffer-b')).toBe('');
    expect(withBoxCode(given, 'image', 'x')).toEqual({ ...given, code: 'x' });
    expect(withBoxCode(given, 'common', 'x')).toEqual({
      ...given,
      common: 'x',
    });
    expect(withBoxCode(given, 'buffer-a', 'x').buffers).toEqual([buffer('x')]);
    expect(withBoxCode(given, 'buffer-b', 'x')).toEqual(given);
    expect(given.buffers).toEqual([buffer('a')]);
  });

  it('adds a buffer that runs as it is, four at most', () => {
    const one = withBuffer(boxes());
    expect(one.buffers).toEqual([buffer(BUFFER_STARTER)]);
    expect(lastBuffer(one)).toBe('buffer-a');
    expect(lastBuffer(boxes())).toBeUndefined();
    const reading = readShader({
      ...one,
      code: 'void mainImage(out vec4 c, in vec2 p) { c = vec4(1.0); }',
    });
    expect(reading.problems).toEqual([]);
    const four = [1, 2, 3].reduce((made) => withBuffer(made), one);
    expect(four.buffers).toHaveLength(4);
    expect(canAddBuffer(one)).toBe(true);
    expect(canAddBuffer(four)).toBe(false);
    expect(withBuffer(four)).toEqual(four);
  });

  it('removes the last buffer, and every read of it', () => {
    const reads = channelFor('buffer-b');
    const given = boxes({
      buffers: [
        { code: 'a', channels: [reads, channelFor('buffer-a'), reads, reads] },
        { code: 'b', channels: [reads, NO_CHANNEL, NO_CHANNEL, NO_CHANNEL] },
      ],
      channels: [channelFor('noise-2d'), reads, NO_CHANNEL, NO_CHANNEL],
    });
    expect(withoutLastBuffer(given)).toEqual(
      boxes({
        buffers: [
          {
            code: 'a',
            channels: [
              NO_CHANNEL,
              channelFor('buffer-a'),
              NO_CHANNEL,
              NO_CHANNEL,
            ],
          },
        ],
        channels: [channelFor('noise-2d'), NO_CHANNEL, NO_CHANNEL, NO_CHANNEL],
      }),
    );
    expect(withoutLastBuffer(boxes())).toEqual(boxes());
  });

  it('reads and sets what a channel of a box reads', () => {
    const given = boxes({ buffers: [buffer('a')] });
    expect(boxChannels(given, 'common')).toBeUndefined();
    expect(boxChannels(given, 'buffer-b')).toBeUndefined();
    expect(boxChannels(given, 'image')).toEqual(noChannels());
    const pick = channelFor('noise-3d');
    expect(withChannel(given, 'image', 2, pick).channels).toEqual([
      NO_CHANNEL,
      NO_CHANNEL,
      pick,
      NO_CHANNEL,
    ]);
    const inBuffer = withChannel(given, 'buffer-a', 0, pick);
    expect(inBuffer.channels).toEqual(noChannels());
    expect(inBuffer.buffers[0]?.channels[0]).toEqual(pick);
    expect(withChannel(given, 'common', 0, pick)).toEqual(given);
    expect(withChannel(given, 'buffer-c', 0, pick)).toEqual(given);
  });

  it('shows the channels a box reads, Common’s, and the ones with a pick', () => {
    const given = boxes({
      code: 'texture(iChannel1, p); // iChannel3',
      common: 'vec4 shared() { return texture(iChannel0, vec2(0.0)); }',
      buffers: [buffer('nothing read')],
      channels: [NO_CHANNEL, NO_CHANNEL, channelFor('noise-2d'), NO_CHANNEL],
    });
    expect(shownChannels(given, 'image')).toEqual([0, 1, 2]);
    expect(shownChannels(given, 'buffer-a')).toEqual([0]);
    expect(shownChannels(given, 'common')).toEqual([]);
  });

  it('says whether more than one box holds code', () => {
    expect(severalBoxes(boxes())).toBe(false);
    expect(severalBoxes(boxes({ common: 'x' }))).toBe(true);
    expect(severalBoxes(boxes({ buffers: [buffer('')] }))).toBe(false);
    expect(severalBoxes(boxes({ code: '', buffers: [buffer('a')] }))).toBe(
      false,
    );
  });

  it('leaves each box the room the others do not take', () => {
    const given = boxes({ common: '12345', buffers: [buffer('123')] });
    expect(roomFor(given, 'image')).toBe(SHADER_CODE_MAX - 8);
    expect(roomFor(given, 'common')).toBe(SHADER_CODE_MAX - 7);
    expect(roomFor(given, 'buffer-a')).toBe(SHADER_CODE_MAX - 9);
  });

  it('tells two sets of boxes apart by any code or pick', () => {
    const given = boxes({ buffers: [buffer('a')] });
    expect(sameBoxes(given, boxes({ buffers: [buffer('a')] }))).toBe(true);
    expect(sameBoxes(given, boxes())).toBe(false);
    expect(sameBoxes(given, { ...given, common: ' ' })).toBe(false);
    expect(
      sameBoxes(given, withChannel(given, 'image', 0, channelFor('noise-2d'))),
    ).toBe(false);
    const more = { ...given, speed: 2 } as ShaderBoxes;
    expect(sameBoxes(given, more)).toBe(true);
  });
});

describe('removing the last of three buffers (227)', () => {
  it('keeps the first two', () => {
    const three = boxes({ buffers: [buffer('a'), buffer('b'), buffer('c')] });
    expect(withoutLastBuffer(three).buffers).toEqual([
      buffer('a'),
      buffer('b'),
    ]);
  });
});

describe('the channel rows of ISF code (228)', () => {
  const isf = (...names: string[]): ShaderBoxes => ({
    code: `/*${JSON.stringify({
      INPUTS: names.map((NAME) => ({ NAME, TYPE: 'image' })),
    })}*/\nvoid main() {}`,
    common: '',
    buffers: [],
    channels: noChannels(),
  });

  it('names each image input’s channel after it, the others iChannel', () => {
    expect(channelNames(isf('inputImage', 'mask'), 'image')).toEqual([
      'inputImage',
      'mask',
      'iChannel2',
      'iChannel3',
    ]);
    expect(channelNames(isf('inputImage'), 'buffer-a')).toEqual([
      'iChannel0',
      'iChannel1',
      'iChannel2',
      'iChannel3',
    ]);
  });

  it('shows a row for each image input, none picked yet', () => {
    expect(shownChannels(isf('inputImage', 'mask'), 'image')).toEqual([0, 1]);
  });
});

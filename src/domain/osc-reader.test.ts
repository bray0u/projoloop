import { describe, expect, it } from 'vitest';
import { readOsc } from './osc-reader';

const pad = (bytes: number[]) => {
  const out = [...bytes];
  while (out.length % 4 !== 0) out.push(0);
  return out;
};
const text = (value: string) =>
  pad(Array.from(value, (letter) => letter.charCodeAt(0)).concat(0));
const int = (value: number) => {
  const view = new DataView(new ArrayBuffer(4));
  view.setInt32(0, value);
  return [...new Uint8Array(view.buffer)];
};
const float = (value: number) => {
  const view = new DataView(new ArrayBuffer(4));
  view.setFloat32(0, value);
  return [...new Uint8Array(view.buffer)];
};
const double = (value: number) => {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, value);
  return [...new Uint8Array(view.buffer)];
};
const message = (
  address: string,
  tags: string | undefined,
  ...args: number[][]
) =>
  new Uint8Array([
    ...text(address),
    ...(tags === undefined ? [] : text(tags)),
    ...args.flat(),
  ]);
const bundle = (...elements: Uint8Array[]) =>
  new Uint8Array([
    ...text('#bundle'),
    ...[0, 0, 0, 0, 0, 0, 0, 1],
    ...elements.flatMap((element) => [...int(element.length), ...element]),
  ]);

describe('reading an OSC packet', () => {
  it('reads a float as a number', () => {
    expect(readOsc(message('/fader1', ',f', float(0.5)))).toEqual([
      { address: '/fader1', value: 0.5, button: false },
    ]);
  });

  it('reads an int and a double as numbers', () => {
    expect(readOsc(message('/a', ',i', int(3)))).toEqual([
      { address: '/a', value: 3, button: false },
    ]);
    expect(readOsc(message('/a', ',d', double(0.25)))).toEqual([
      { address: '/a', value: 0.25, button: false },
    ]);
  });

  it('reads only the first value', () => {
    expect(readOsc(message('/xy', ',ff', float(0.25), float(0.75)))).toEqual([
      { address: '/xy', value: 0.25, button: false },
    ]);
  });

  it('reads true and false as a press and a release', () => {
    expect(readOsc(message('/go', ',T'))).toEqual([
      { address: '/go', value: 1, button: true },
    ]);
    expect(readOsc(message('/go', ',F'))).toEqual([
      { address: '/go', value: 0, button: true },
    ]);
  });

  it('reads a message with no value, or an impulse, as a press then a release', () => {
    const pulse = [
      { address: '/go', value: 1, button: true },
      { address: '/go', value: 0, button: true },
    ];
    expect(readOsc(message('/go', ','))).toEqual(pulse);
    expect(readOsc(message('/go', ',I'))).toEqual(pulse);
    expect(readOsc(message('/go', undefined))).toEqual(pulse);
  });

  it('ignores a message whose first value is not a number or a switch', () => {
    const word = [...text('hello')];
    expect(readOsc(message('/a', ',s', word))).toEqual([]);
    expect(readOsc(message('/a', ',N'))).toEqual([]);
  });

  it('drops a number that is not finite', () => {
    expect(readOsc(message('/a', ',f', float(Number.NaN)))).toEqual([]);
    expect(
      readOsc(message('/a', ',f', float(Number.POSITIVE_INFINITY))),
    ).toEqual([]);
  });

  it('reads every message of a bundle, nested ones too', () => {
    const packet = bundle(
      message('/a', ',f', float(1)),
      bundle(message('/b', ',i', int(2))),
    );
    expect(readOsc(packet)).toEqual([
      { address: '/a', value: 1, button: false },
      { address: '/b', value: 2, button: false },
    ]);
  });

  it('drops an address that is not one', () => {
    expect(readOsc(message('fader', ',f', float(1)))).toEqual([]);
    expect(readOsc(message('/with space', ',f', float(1)))).toEqual([]);
    expect(readOsc(message(`/${'a'.repeat(300)}`, ',f', float(1)))).toEqual([]);
  });

  it('drops a packet that is cut short or malformed, without throwing', () => {
    expect(readOsc(new Uint8Array([]))).toEqual([]);
    expect(readOsc(new Uint8Array([0x2f, 0x61]))).toEqual([]);
    expect(readOsc(message('/a', ',f', [0, 0]))).toEqual([]);
    const lying = bundle(message('/a', ',f', float(1)));
    lying.set(int(9999), 16);
    expect(readOsc(lying)).toEqual([]);
  });

  it('reads an address and a tag string whose length fills the padding', () => {
    expect(readOsc(message('/abc', ',f', float(1)))).toEqual([
      { address: '/abc', value: 1, button: false },
    ]);
    expect(readOsc(message('/ab', ',ff', float(1), float(2)))).toEqual([
      { address: '/ab', value: 1, button: false },
    ]);
  });

  it('does not take a packet for a bundle unless it starts with #bundle', () => {
    const fake = bundle(message('/a', ',f', float(1)));
    fake[0] = 'X'.charCodeAt(0);
    expect(readOsc(fake)).toEqual([]);
  });

  it('never reads past its own bytes, even when more follow in memory', () => {
    const inner = message('/a', ',f', float(1));
    const whole = bundle(inner);
    const lying = new Uint8Array(whole.length + inner.length);
    lying.set(whole);
    lying.set(inner, whole.length);
    lying.set(int(inner.length * 2), 16);
    expect(readOsc(lying.subarray(0, whole.length))).toEqual([]);
  });

  const nested = (levels: number) => {
    let packet = message('/deep', ',f', float(1));
    for (let level = 0; level < levels; level++) packet = bundle(packet);
    return packet;
  };

  it('reads bundles nested up to eight deep, and no deeper', () => {
    expect(readOsc(nested(8))).toHaveLength(1);
    expect(readOsc(nested(9))).toEqual([]);
  });

  it('stops nesting bundles at a depth', () => {
    let packet = message('/deep', ',f', float(1));
    for (let level = 0; level < 20; level++) packet = bundle(packet);
    expect(readOsc(packet)).toEqual([]);
  });
});

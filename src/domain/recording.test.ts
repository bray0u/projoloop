import { describe, expect, it } from 'vitest';
import {
  frameSlot,
  recordFileName,
  recordFormat,
  runningTime,
  keptTime,
} from './recording';

describe('recordFormat', () => {
  it('keeps a 1080p output as it is, at 12 Mbit/s, level 4.0', () => {
    expect(recordFormat(1920, 1080)).toEqual({
      width: 1920,
      height: 1080,
      codec: 'avc1.640028',
      bitrate: 12_000_000,
    });
  });

  it('rounds an odd size down to even', () => {
    expect(recordFormat(1365, 769)).toMatchObject({ width: 1364, height: 768 });
  });

  it('scales the bitrate with the pixels and takes level 5.1 above 1080p', () => {
    expect(recordFormat(3840, 2160)).toEqual({
      width: 3840,
      height: 2160,
      codec: 'avc1.640033',
      bitrate: 48_000_000,
    });
  });

  it('takes level 4.0 up to 8192 macroblocks', () => {
    expect(recordFormat(2048, 1024)?.codec).toBe('avc1.640028');
    expect(recordFormat(2048, 1040)?.codec).toBe('avc1.640033');
  });

  it('refuses a size H.264 level 5.1 cannot hold', () => {
    expect(recordFormat(4096, 2304)).toBeDefined();
    expect(recordFormat(4096, 2320)).toBeUndefined();
    expect(recordFormat(5000, 100)).toBeUndefined();
    expect(recordFormat(2304, 4096)).toBeDefined();
    expect(recordFormat(100, 5000)).toBeUndefined();
  });

  it('refuses a size under 2 pixels', () => {
    expect(recordFormat(1, 1080)).toBeUndefined();
    expect(recordFormat(1080, 1)).toBeUndefined();
    expect(recordFormat(2, 2)).toMatchObject({ width: 2, height: 2 });
  });
});

describe('frameSlot', () => {
  it('counts 30 slots a second from the start', () => {
    expect(frameSlot(0)).toBe(0);
    expect(frameSlot(33.3)).toBe(0);
    expect(frameSlot(33.34)).toBe(1);
    expect(frameSlot(1000)).toBe(30);
  });
});

describe('recordFileName', () => {
  const at = new Date(2026, 11, 7, 21, 5, 9);

  it('names the project, the output and the time', () => {
    expect(recordFileName('Sample project', 'Main screen', at)).toBe(
      'Sample project · Main screen 2026-12-07 21-05.mp4',
    );
  });

  it('drops the characters Windows refuses in a file name', () => {
    expect(recordFileName('A/B: "C"', 'Wall <1>?*|\\', at)).toBe(
      'AB C · Wall 1 2026-12-07 21-05.mp4',
    );
    expect(recordFileName('Tab\there', 'Line\u0001', at)).toBe(
      'Tabhere · Line 2026-12-07 21-05.mp4',
    );
  });
});

describe('runningTime', () => {
  it('shows hours, minutes and seconds', () => {
    expect(runningTime(0)).toBe('0:00:00');
    expect(runningTime(754_999)).toBe('0:12:34');
    expect(runningTime(3_600_000)).toBe('1:00:00');
  });
});

describe('keptTime', () => {
  it('shows minutes and seconds under an hour', () => {
    expect(keptTime(252_400)).toBe('4:12');
    expect(keptTime(5_000)).toBe('0:05');
  });

  it('shows hours past an hour', () => {
    expect(keptTime(3_725_000)).toBe('1:02:05');
  });
});

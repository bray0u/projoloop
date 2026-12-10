import { describe, expect, it } from 'vitest';
import {
  barBeatText,
  clampTime,
  clockText,
  fitTime,
  lengthText,
  placeFormat,
  rulerMarks,
  sideStep,
  sideText,
  snapStep,
  snapTime,
  spanFormat,
  timeX,
  xTime,
  zoomedTime,
} from './arrange-geometry';

describe('the Timeline view’s time', () => {
  it('maps time to pixels and back, fitted and zoomed around a point', () => {
    const view = fitTime(640, 64);
    expect(view).toEqual({ pps: 10, scroll: 0 });
    expect(timeX(32, view)).toBe(320);
    expect(xTime(320, view)).toBe(32);
    const zoomed = zoomedTime(view, 2, 320, 64, 640);
    expect(xTime(320, zoomed)).toBeCloseTo(32);
    expect(clampTime({ pps: 10, scroll: 900 }, 64, 640).scroll).toBe(0);
    expect(clampTime({ pps: 10, scroll: 0 }, 64, 320).scroll).toBe(0);
    expect(clampTime({ pps: 10, scroll: -5 }, 64, 320).scroll).toBe(0);
  });

  it('snaps to the unit’s steps, never before 0; Alt leaves it', () => {
    expect(snapStep('bars', 'bar')).toBe(4);
    expect(snapStep('seconds', '1/10 s')).toBe(0.1);
    expect(snapStep('minutes', 'gone')).toBe(60);
    expect(snapTime(33, 4)).toBe(32);
    expect(snapTime(-3, 4)).toBe(0);
    expect(snapTime(33, 4, true)).toBe(33);
  });

  it('gives a side one snap step: bars as they are, seconds never over 1 s', () => {
    expect(sideStep('bars', 4)).toBe(4);
    expect(sideStep('bars', 0.25)).toBe(0.25);
    expect(sideStep('seconds', 0.1)).toBe(0.1);
    expect(sideStep('seconds', 0.5)).toBe(0.5);
    expect(sideStep('seconds', 1)).toBe(1);
    expect(sideStep('seconds', 10)).toBe(1);
    expect(sideStep('minutes', 60)).toBe(1);
  });

  it('writes a side’s length in beats, or in seconds', () => {
    expect(sideText('bars', 6)).toBe('6 beats');
    expect(sideText('bars', 1)).toBe('1 beat');
    expect(sideText('bars', 0.5)).toBe('0.5 beats');
    expect(sideText('bars', 2.13333)).toBe('2.13 beats');
    expect(sideText('bars', 0.999)).toBe('1 beat');
    expect(sideText('seconds', 2)).toBe('2 s');
    expect(sideText('seconds', 0.5)).toBe('0.5 s');
    expect(sideText('seconds', 1)).toBe('1 s');
    expect(sideText('seconds', 0.30000000000000004)).toBe('0.3 s');
    expect(sideText('minutes', 12)).toBe('12 s');
  });

  it('writes a place as bar.beat, seconds, or m:ss, and reads them back', () => {
    expect(barBeatText(32)).toBe('9.1');
    expect(barBeatText(33.5)).toBe('9.2.5');
    const bars = placeFormat('bars');
    expect(bars.parse('9.1')).toBe(32);
    expect(bars.parse('9.2.5')).toBe(33.5);
    expect(bars.parse('9')).toBe(32);
    expect(bars.parse('9.5')).toBeUndefined();
    expect(bars.parse('0.1')).toBeUndefined();
    expect(bars.parse('1.1')).toBe(0);
    expect(bars.parse('9.4')).toBe(35);
    expect(bars.parse('9.4.5')).toBe(35.5);
    expect(bars.parse('9.0')).toBeUndefined();
    expect(placeFormat('seconds').parse('')).toBeUndefined();
    expect(placeFormat('seconds').parse('x')).toBeUndefined();
    expect(placeFormat('seconds').parse('45')).toBe(45);
    const minutes = placeFormat('minutes');
    expect(minutes.format(125.5)).toBe('2:05.5');
    expect(minutes.parse('2:05')).toBe(125);
    expect(minutes.parse('2')).toBe(120);
    expect(minutes.parse('2:75')).toBeUndefined();
    expect(minutes.parse('2:60')).toBeUndefined();
    expect(minutes.parse('2:59.5')).toBe(179.5);
    expect(minutes.parse('')).toBeUndefined();
    expect(minutes.parse('two')).toBeUndefined();
    expect(clockText(0.1)).toBe('0:00.1');
    expect(clockText(42)).toBe('0:42');
  });

  it('writes a length in bars, or as a clock', () => {
    expect(spanFormat('bars').format(64)).toBe('16');
    expect(spanFormat('bars').parse('4')).toBe(16);
    expect(lengthText('bars', 64)).toBe('16 bars');
    expect(lengthText('bars', 4)).toBe('1 bar');
    expect(lengthText('seconds', 120)).toBe('2:00');
  });

  it('marks every bar while there is room, else every other one; times every 10 s or more', () => {
    const bars = rulerMarks('bars', 64, { pps: 10, scroll: 0 }, 640);
    expect(bars.map((mark) => mark.label)).toEqual(
      Array.from({ length: 16 }, (_, index) => String(index + 1)),
    );
    const tight = rulerMarks('bars', 64, { pps: 4, scroll: 0 }, 256);
    expect(tight.map((mark) => mark.label).slice(0, 3)).toEqual([
      '1',
      '3',
      '5',
    ]);
    const time = rulerMarks('seconds', 120, { pps: 5, scroll: 0 }, 600);
    expect(time.map((mark) => mark.label)).toEqual(
      Array.from({ length: 12 }, (_, index) => clockText(index * 10)),
    );
  });

  it('marks what is in view once scrolled, at their places', () => {
    const scrolled = rulerMarks('bars', 64, { pps: 4, scroll: 100 }, 256);
    expect(scrolled).toEqual([
      { x: 28, label: '9' },
      { x: 60, label: '11' },
      { x: 92, label: '13' },
      { x: 124, label: '15' },
    ]);
    const roomy = rulerMarks('bars', 16, { pps: 6, scroll: 0 }, 96);
    expect(roomy.map((mark) => mark.label)).toEqual(['1', '2', '3', '4']);
    const times = rulerMarks('seconds', 60, { pps: 24, scroll: 100 }, 100);
    expect(times).toEqual([
      { x: 44, label: '0:06' },
      { x: 92, label: '0:08' },
    ]);
  });
});

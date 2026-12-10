import { describe, expect, it } from 'vitest';
import { hasCameraSettings } from './camera-settings';

describe('Windows’ Cameras page', () => {
  it('is there from Windows 11 (build 22000) on', () => {
    expect(hasCameraSettings('win32', '10.0.22000')).toBe(true);
    expect(hasCameraSettings('win32', '10.0.26200')).toBe(true);
  });

  it('is not there on Windows 10, where the address opens the Camera app', () => {
    expect(hasCameraSettings('win32', '10.0.19045')).toBe(false);
    expect(hasCameraSettings('win32', '10.0.21999')).toBe(false);
  });

  it('is not there on macOS or Linux', () => {
    expect(hasCameraSettings('darwin', '24.1.0')).toBe(false);
    expect(hasCameraSettings('linux', '6.8.0')).toBe(false);
  });

  it('is not there when the version can’t be read', () => {
    expect(hasCameraSettings('win32', '')).toBe(false);
    expect(hasCameraSettings('win32', '10.0')).toBe(false);
  });
});

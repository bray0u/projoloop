import { describe, expect, it } from 'vitest';
import {
  captureOnly,
  isClipboardWrite,
  isFullscreen,
  isLocalFonts,
  isMidi,
  displayMediaAnswer,
  systemAudioAnswer,
} from './media-permissions';

describe('isMidi', () => {
  it('is true for the MIDI permissions only', () => {
    expect(isMidi('midi')).toBe(true);
    expect(isMidi('midiSysex')).toBe(true);
    expect(isMidi('media')).toBe(false);
    expect(isMidi('geolocation')).toBe(false);
  });
});

describe('isFullscreen', () => {
  it('is true for the HTML fullscreen request only: the preview’s Fullscreen', () => {
    expect(isFullscreen('fullscreen')).toBe(true);
    expect(isFullscreen('pointerLock')).toBe(false);
    expect(isFullscreen('media')).toBe(false);
  });
});

describe('isLocalFonts', () => {
  it('is true for listing the installed fonts only: the Text source', () => {
    expect(isLocalFonts('local-fonts')).toBe(true);
    expect(isLocalFonts('local-network')).toBe(false);
    expect(isLocalFonts('media')).toBe(false);
  });
});

describe('isClipboardWrite', () => {
  it('is true for writing text to the clipboard only: Copy', () => {
    expect(isClipboardWrite('clipboard-sanitized-write')).toBe(true);
    expect(isClipboardWrite('clipboard-read')).toBe(false);
    expect(isClipboardWrite('media')).toBe(false);
  });
});

describe('captureOnly', () => {
  it('allows video, audio, or both', () => {
    expect(captureOnly('media', { mediaTypes: ['video'] })).toBe(true);
    expect(captureOnly('media', { mediaTypes: ['audio'] })).toBe(true);
    expect(captureOnly('media', { mediaTypes: ['video', 'audio'] })).toBe(true);
  });

  it('allows display capture of audio and video, the request Windows system audio makes', () => {
    expect(
      captureOnly('display-capture', { mediaTypes: ['audio', 'video'] }),
    ).toBe(true);
    expect(
      captureOnly('display-capture', { mediaTypes: ['audio', 'screen'] }),
    ).toBe(false);
    expect(captureOnly('display-capture', {})).toBe(false);
  });

  it('denies other media types, an empty or missing list, and other permissions', () => {
    expect(captureOnly('media', { mediaTypes: ['audio', 'screen'] })).toBe(
      false,
    );
    expect(captureOnly('media', { mediaTypes: [] })).toBe(false);
    expect(captureOnly('media', {})).toBe(false);
    expect(captureOnly('media', null)).toBe(false);
    expect(captureOnly('geolocation', { mediaTypes: ['audio'] })).toBe(false);
  });
});

describe('systemAudioAnswer', () => {
  it('answers the app on Windows with loopback audio and the screen', () => {
    expect(
      systemAudioAnswer({ fromApp: true, platform: 'win32', screen: 'S' }),
    ).toEqual({ video: 'S', audio: 'loopback' });
  });

  it('refuses another page, another platform, or no screen', () => {
    expect(
      systemAudioAnswer({ fromApp: false, platform: 'win32', screen: 'S' }),
    ).toBeUndefined();
    expect(
      systemAudioAnswer({ fromApp: true, platform: 'darwin', screen: 'S' }),
    ).toBeUndefined();
    expect(
      systemAudioAnswer({
        fromApp: true,
        platform: 'win32',
        screen: undefined,
      }),
    ).toBeUndefined();
  });
});

describe('displayMediaAnswer', () => {
  const ask = {
    fromApp: true,
    platform: 'darwin',
    audioRequested: false,
    picked: 'W' as string | undefined,
    screen: 'S' as string | undefined,
  };

  it('gives the picked surface, video only, to a request without audio', () => {
    expect(displayMediaAnswer(ask)).toEqual({ video: 'W' });
  });

  it('answers a request with audio as system audio, never with the pick', () => {
    expect(
      displayMediaAnswer({ ...ask, platform: 'win32', audioRequested: true }),
    ).toEqual({ video: 'S', audio: 'loopback' });
  });

  it('answers system audio when nothing is picked', () => {
    expect(
      displayMediaAnswer({ ...ask, platform: 'win32', picked: undefined }),
    ).toEqual({ video: 'S', audio: 'loopback' });
    expect(displayMediaAnswer({ ...ask, picked: undefined })).toBeUndefined();
  });

  it('refuses another page, even with a pick', () => {
    expect(displayMediaAnswer({ ...ask, fromApp: false })).toBeUndefined();
  });
});

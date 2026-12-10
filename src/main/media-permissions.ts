const MIDI = ['midi', 'midiSysex'];

export function isMidi(permission: string): boolean {
  return MIDI.includes(permission);
}

export function isFullscreen(permission: string): boolean {
  return permission === 'fullscreen';
}

export function isLocalFonts(permission: string): boolean {
  return permission === 'local-fonts';
}

export function isClipboardWrite(permission: string): boolean {
  return permission === 'clipboard-sanitized-write';
}

export function captureOnly(permission: string, details: unknown): boolean {
  if (permission !== 'media' && permission !== 'display-capture') return false;
  const types =
    typeof details === 'object' && details !== null && 'mediaTypes' in details
      ? details.mediaTypes
      : undefined;
  return (
    Array.isArray(types) &&
    types.length > 0 &&
    types.every((type) => type === 'video' || type === 'audio')
  );
}

export function systemAudioAnswer<Source>(options: {
  fromApp: boolean;
  platform: string;
  screen: Source | undefined;
}): { video: Source; audio: 'loopback' } | undefined {
  const { fromApp, platform, screen } = options;
  if (!fromApp || platform !== 'win32' || screen === undefined) {
    return undefined;
  }
  return { video: screen, audio: 'loopback' };
}

export const REFUSED_DISPLAY_MEDIA = {};

export function displayMediaAnswer<Source>(options: {
  fromApp: boolean;
  platform: string;
  audioRequested: boolean;
  picked: Source | undefined;
  screen: Source | undefined;
}): { video: Source; audio?: 'loopback' } | undefined {
  const { fromApp, audioRequested, picked } = options;
  if (!fromApp) return undefined;
  if (picked !== undefined && !audioRequested) return { video: picked };
  return systemAudioAnswer(options);
}

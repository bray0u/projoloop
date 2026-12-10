export const CAMERA_SETTINGS_PAGE = 'ms-settings:camera';

const FIRST_BUILD = 22000;

export function hasCameraSettings(platform: string, release: string): boolean {
  if (platform !== 'win32') return false;
  const build = Number(release.split('.')[2]);
  return Number.isInteger(build) && build >= FIRST_BUILD;
}

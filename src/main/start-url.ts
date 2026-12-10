export const APP_HOST = 'projoloop';

export const APP_START_URL = `app://${APP_HOST}/index.html`;

export function resolveDevServerUrl(options: {
  isPackaged: boolean;
  devServerUrl: string | undefined;
}): string | undefined {
  if (options.isPackaged || !options.devServerUrl) return undefined;
  return options.devServerUrl;
}

export function resolveStartUrl(devServerUrl: string | undefined): string {
  return devServerUrl ?? APP_START_URL;
}

export function sameOrigin(
  a: string | undefined,
  b: string | undefined,
): boolean {
  if (!a || !b || !URL.canParse(a) || !URL.canParse(b)) return false;
  const left = new URL(a);
  const right = new URL(b);
  return left.protocol === right.protocol && left.host === right.host;
}

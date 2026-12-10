import { describe, expect, it } from 'vitest';
import {
  APP_START_URL,
  resolveDevServerUrl,
  resolveStartUrl,
  sameOrigin,
} from './start-url';

const devServerUrl = 'http://localhost:5173/';

describe('resolveDevServerUrl', () => {
  it('uses the dev server in an unpackaged build that names one', () => {
    expect(resolveDevServerUrl({ isPackaged: false, devServerUrl })).toBe(
      devServerUrl,
    );
  });

  it('ignores the dev server in a packaged build', () => {
    expect(
      resolveDevServerUrl({ isPackaged: true, devServerUrl }),
    ).toBeUndefined();
  });

  it.each([undefined, ''])('has none when the setting is %j', (value) => {
    expect(
      resolveDevServerUrl({ isPackaged: false, devServerUrl: value }),
    ).toBeUndefined();
  });
});

describe('resolveStartUrl', () => {
  it('starts from the app protocol without a dev server', () => {
    expect(APP_START_URL).toBe('app://projoloop/index.html');
    expect(resolveStartUrl(undefined)).toBe(APP_START_URL);
  });

  it('starts from the dev server when there is one', () => {
    expect(resolveStartUrl(devServerUrl)).toBe(devServerUrl);
  });
});

describe('sameOrigin for navigation', () => {
  it('blocks every navigation without a dev server', () => {
    expect(sameOrigin(APP_START_URL, undefined)).toBe(false);
    expect(sameOrigin('https://example.com/', undefined)).toBe(false);
  });

  it('allows only the dev server origin in dev', () => {
    expect(sameOrigin('http://localhost:5173/x', devServerUrl)).toBe(true);
    expect(sameOrigin('http://localhost:5174/', devServerUrl)).toBe(false);
    expect(sameOrigin('https://localhost:5173/', devServerUrl)).toBe(false);
    expect(sameOrigin('https://example.com/', devServerUrl)).toBe(false);
    expect(sameOrigin('not a url', devServerUrl)).toBe(false);
  });
});

describe('sameOrigin for senders', () => {
  it('trusts frames from the start origin only', () => {
    expect(sameOrigin('app://projoloop/index.html', APP_START_URL)).toBe(true);
    expect(sameOrigin('app://other/index.html', APP_START_URL)).toBe(false);
    expect(sameOrigin('https://example.com/', APP_START_URL)).toBe(false);
    expect(sameOrigin('http://localhost:5173/', devServerUrl)).toBe(true);
    expect(sameOrigin('app://projoloop/', devServerUrl)).toBe(false);
  });

  it('distrusts a frame without a readable address', () => {
    expect(sameOrigin(undefined, APP_START_URL)).toBe(false);
    expect(sameOrigin('', APP_START_URL)).toBe(false);
  });
});

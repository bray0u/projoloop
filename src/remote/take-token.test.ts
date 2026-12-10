import { describe, expect, it } from 'vitest';
import { REMOTE_TOKEN_PARAM } from '../domain/remote';
import { takeTokenOutOfAddress } from './take-token';

const historyOf = () => {
  const addresses: string[] = [];
  return {
    addresses,
    replaceState: (_data: null, _unused: string, url: string) => {
      addresses.push(url);
    },
  };
};

describe('takeTokenOutOfAddress', () => {
  it('gives the key and leaves the address bar without it, since screens get shared', () => {
    const history = historyOf();
    const token = takeTokenOutOfAddress(
      { search: `?${REMOTE_TOKEN_PARAM}=k3y&x=1`, pathname: '/' },
      history,
    );
    expect(token).toBe('k3y');
    expect(history.addresses).toEqual(['/']);
  });

  it('gives no key for an address without one, and leaves the path', () => {
    const history = historyOf();
    expect(takeTokenOutOfAddress({ search: '', pathname: '/' }, history)).toBe(
      '',
    );
    expect(history.addresses).toEqual(['/']);
  });
});

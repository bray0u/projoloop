import { describe, expect, it } from 'vitest';
import { localAddresses, remoteAddress, shownAddress } from './remote-address';

const v4 = (address: string, internal = false) => ({
  address,
  family: 'IPv4',
  internal,
});

const INTERFACES = {
  'vEthernet (WSL)': [v4('172.19.0.1')],
  'Wi-Fi': [
    { address: 'fe80::1', family: 'IPv6', internal: false },
    v4('192.168.1.20'),
  ],
  Loopback: [v4('127.0.0.1', true)],
};

describe('the address a phone opens', () => {
  it('lists this computer’s network addresses, never the loopback or IPv6', () => {
    expect(localAddresses(INTERFACES)).toEqual([
      { name: 'vEthernet (WSL)', address: '172.19.0.1' },
      { name: 'Wi-Fi', address: '192.168.1.20' },
    ]);
    expect(localAddresses({ gone: undefined })).toEqual([]);
  });

  it('shows the one the network traffic leaves by', () => {
    expect(shownAddress(INTERFACES, '192.168.1.20')).toBe('192.168.1.20');
    expect(shownAddress(INTERFACES, '172.19.0.1')).toBe('172.19.0.1');
  });

  it('with no route, or a route that is not ours, skips a virtual adapter', () => {
    expect(shownAddress(INTERFACES, undefined)).toBe('192.168.1.20');
    expect(shownAddress(INTERFACES, '10.0.0.9')).toBe('192.168.1.20');
  });

  it('takes a virtual adapter when it is the only one', () => {
    const only = { 'vEthernet (WSL)': [v4('172.19.0.1')] };
    expect(shownAddress(only, undefined)).toBe('172.19.0.1');
  });

  it('has none without a network', () => {
    expect(
      shownAddress({ Loopback: [v4('127.0.0.1', true)] }, undefined),
    ).toBeUndefined();
  });

  it('carries the port and the access key', () => {
    expect(remoteAddress('192.168.1.20', 47820, 'abc')).toBe(
      'http://192.168.1.20:47820/?t=abc',
    );
  });
});

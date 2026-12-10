import { REMOTE_TOKEN_PARAM } from '../domain/remote';

export type Interfaces = Record<
  string,
  readonly { address: string; family: string; internal: boolean }[] | undefined
>;

interface LocalAddress {
  name: string;
  address: string;
}

export function localAddresses(interfaces: Interfaces): LocalAddress[] {
  return Object.entries(interfaces).flatMap(([name, entries]) =>
    (entries ?? [])
      .filter((entry) => entry.family === 'IPv4' && !entry.internal)
      .map((entry) => ({ name, address: entry.address })),
  );
}

const VIRTUAL = /^vEthernet\b/i;

export function shownAddress(
  interfaces: Interfaces,
  routed: string | undefined,
): string | undefined {
  const local = localAddresses(interfaces);
  const found =
    local.find((entry) => entry.address === routed) ??
    local.find((entry) => !VIRTUAL.test(entry.name)) ??
    local[0];
  return found?.address;
}

export function remoteAddress(
  host: string,
  port: number,
  token: string,
): string {
  return `http://${host}:${String(port)}/?${REMOTE_TOKEN_PARAM}=${token}`;
}

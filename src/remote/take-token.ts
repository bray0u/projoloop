import { REMOTE_TOKEN_PARAM } from '../domain/remote';

export interface Address {
  search: string;
  pathname: string;
}

export interface AddressHistory {
  replaceState: (data: null, unused: string, url: string) => void;
}

export function takeTokenOutOfAddress(
  address: Address,
  history: AddressHistory,
): string {
  const token =
    new URLSearchParams(address.search).get(REMOTE_TOKEN_PARAM) ?? '';
  history.replaceState(null, '', address.pathname);
  return token;
}

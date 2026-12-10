import type { ProjoloopApi } from '../domain/bridge';

declare global {
  interface Window {
    projoloop: ProjoloopApi;
  }
}

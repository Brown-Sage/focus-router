import type { SessionApi } from '../shared/types';

declare global {
  interface Window {
    api: SessionApi;
  }
}

export {};

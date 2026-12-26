/// <reference types="vite/client" />

import type { NexaLeapApi } from '@shared/api';

declare global {
  interface Window {
    nexaleap: NexaLeapApi;
  }
}

export {};

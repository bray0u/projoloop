/// <reference types="vite/types/importMeta.d.ts" />

export const FILES: Readonly<Record<string, unknown>> = import.meta.glob(
  ['../*/*.ts', '!../*/*.test.ts', '!../format/*'],
  { eager: true },
);

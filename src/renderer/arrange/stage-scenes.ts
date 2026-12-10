import { createStore, type StoreApi } from 'zustand/vanilla';

export type StageScenes = ReadonlyMap<string, string | null>;

export type StageScenesStore = StoreApi<StageScenes>;

export const NO_STAGE_SCENES: StageScenes = new Map();

export const createStageScenes = (): StageScenesStore =>
  createStore<StageScenes>(() => NO_STAGE_SCENES);

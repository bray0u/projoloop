import { createContext, useContext } from 'react';
import { useStore } from 'zustand';
import type { ShaderLimitApi } from '../../domain/bridge';
import { SHADERS_PER_SCENE_DEFAULT } from '../../domain/definitions/shader';
import { createKeptStore, type KeptStore } from './kept-store';

export type ShaderLimitStore = KeptStore<number>;

export function createShaderLimitStore(api?: ShaderLimitApi): ShaderLimitStore {
  return createKeptStore(
    SHADERS_PER_SCENE_DEFAULT,
    api && {
      load: () => api.shadersPerScene(),
      save: (count) => api.saveShadersPerScene(count),
    },
  );
}

const ShaderLimitContext = createContext<ShaderLimitStore | undefined>(
  undefined,
);

export const ShaderLimitProvider = ShaderLimitContext.Provider;

const FALLBACK = createShaderLimitStore();

export function useShaderLimitStore(): ShaderLimitStore {
  return useContext(ShaderLimitContext) ?? FALLBACK;
}

export function useShadersPerScene(): number {
  return useStore(useShaderLimitStore());
}

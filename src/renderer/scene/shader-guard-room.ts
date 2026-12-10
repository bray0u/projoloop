import { createContext, useContext } from 'react';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import type { ShaderHold } from '../../runtime/shader-pictures';
import { isHeld, type ShaderGuard } from '../shader-guard';

const ShaderGuardContext = createContext<ShaderGuard | undefined>(undefined);

export const ShaderGuardProvider = ShaderGuardContext.Provider;

export function useShaderGuard(): ShaderGuard | undefined {
  return useContext(ShaderGuardContext);
}

const NOTHING_HELD = createStore<ShaderHold>(() => []);

export function useHeldShaders(sourceIds: readonly string[]): string[] {
  const held = useStore(useShaderGuard()?.held ?? NOTHING_HELD);
  return sourceIds.filter((id) => isHeld(held, id));
}

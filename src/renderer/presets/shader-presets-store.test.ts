import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultShaderParameters } from '../../domain/definitions/shader';
import {
  shaderPresetBody,
  shaderPresetFile,
  type ShaderPreset,
} from '../../domain/shader-presets';
import { createShaderPresetServices } from './shader-presets-store';

const preset = (name: string, speed = 1): ShaderPreset => ({
  name,
  shader: { ...shaderPresetBody(defaultShaderParameters()), speed },
});

function fakeApi(mine: unknown[] = [], stills: [string, number][] = []) {
  return {
    myShaderPresets: vi.fn(() => Promise.resolve(mine)),
    saveShaderPreset: vi.fn(() => Promise.resolve()),
    renameShaderPreset: vi.fn(() => Promise.resolve()),
    deleteShaderPreset: vi.fn(() => Promise.resolve()),
    shaderStills: vi.fn(() =>
      Promise.resolve(
        stills.map(([name, byte]) => ({
          name,
          picture: new Uint8Array([byte]),
        })),
      ),
    ),
  };
}

const names = (services: ReturnType<typeof createShaderPresetServices>) =>
  services.all.getState().map(({ name }) => name);

describe('the user’s Custom shader presets in the interface', () => {
  it('lists those main read that check out, by name', async () => {
    const services = createShaderPresetServices(
      fakeApi([
        shaderPresetFile(preset('Plasma')),
        { nope: true },
        shaderPresetFile(preset('Neon grid')),
      ]),
    );
    await vi.waitFor(() => {
      expect(names(services)).toEqual(['Neon grid', 'Plasma']);
    });
  });

  it('saves, renames and deletes at once, then through main, in order, the still with it', async () => {
    const api = fakeApi();
    const services = createShaderPresetServices(api);
    const still = new Blob([new Uint8Array([9])], { type: 'image/webp' });
    services.save(preset('Neon grid'), still);
    services.save(preset('NEON GRID', 2), still);
    expect(names(services)).toEqual(['NEON GRID']);
    expect([...services.stills.getState().keys()]).toEqual(['NEON GRID']);
    services.rename(preset('Grid', 2), 'NEON GRID');
    expect(names(services)).toEqual(['Grid']);
    expect([...services.stills.getState().keys()]).toEqual(['Grid']);
    services.remove('grid');
    expect(names(services)).toEqual([]);
    expect(services.stills.getState().size).toBe(0);
    await vi.waitFor(() => {
      expect(api.deleteShaderPreset).toHaveBeenCalledWith('grid');
    });
    expect(api.saveShaderPreset).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: 'NEON GRID' }),
      new Uint8Array([9]),
    );
    expect(api.renameShaderPreset).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Grid' }),
      'NEON GRID',
    );
  });

  it('asks main for the stills once, keeping one saved meanwhile', async () => {
    const api = fakeApi(
      [],
      [
        ['Plasma', 1],
        ['Grid', 2],
      ],
    );
    const services = createShaderPresetServices(api);
    services.save(preset('Grid'), new Blob([new Uint8Array([3])]));
    const mine = services.stills.getState().get('Grid');
    services.loadStills();
    services.loadStills();
    await vi.waitFor(() => {
      expect(services.stills.getState().size).toBe(2);
    });
    expect(services.stills.getState().get('Grid')).toBe(mine);
    expect(api.shaderStills).toHaveBeenCalledTimes(1);
  });

  it('keeps a change made before main answers', async () => {
    let answer: (files: unknown[]) => void = () => undefined;
    const services = createShaderPresetServices({
      ...fakeApi(),
      myShaderPresets: () =>
        new Promise<unknown[]>((resolve) => {
          answer = resolve;
        }),
    });
    services.save(preset('Mine'), undefined);
    answer([]);
    await Promise.resolve();
    expect(names(services)).toEqual(['Mine']);
  });

  it('keeps a rename or a delete made before main answers', async () => {
    for (const change of ['rename', 'remove'] as const) {
      let answer: (files: unknown[]) => void = () => undefined;
      const services = createShaderPresetServices({
        ...fakeApi(),
        myShaderPresets: () =>
          new Promise<unknown[]>((resolve) => {
            answer = resolve;
          }),
      });
      if (change === 'rename') services.rename(preset('Mine'), 'Old');
      else services.remove('Old');
      answer([shaderPresetFile(preset('Old'))]);
      await Promise.resolve();
      expect(names(services)).toEqual(change === 'rename' ? ['Mine'] : []);
    }
  });
});

describe('the stills of the user’s Custom shader presets', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  const still = (byte: number) =>
    new Blob([new Uint8Array([byte])], { type: 'image/webp' });

  it('keeps each still under its name, lets go of one replaced or deleted, and moves one renamed', () => {
    const revoked = vi.spyOn(URL, 'revokeObjectURL');
    const services = createShaderPresetServices();
    const address = (name: string) => services.stills.getState().get(name);
    services.save(preset('Grid'), still(1));
    services.save(preset('Rings'), still(2));
    const rings = address('Rings');
    const first = address('Grid');
    services.save(preset('Grid'), still(3));
    expect(revoked.mock.calls).toEqual([[first]]);
    const second = address('Grid');
    services.rename(preset('Neon'), 'Grid');
    expect(address('Neon')).toBe(second);
    expect(address('Grid')).toBeUndefined();
    expect(revoked).toHaveBeenCalledTimes(1);
    services.remove('Neon');
    expect(revoked.mock.calls.at(-1)).toEqual([second]);
    expect(address('Rings')).toBe(rings);
    expect(names(services)).toEqual(['Rings']);
  });

  it('renames over another preset of the user, and one with no still', () => {
    const services = createShaderPresetServices();
    services.save(preset('Grid'), undefined);
    services.save(preset('Rings', 2), still(1));
    services.rename(preset('Rings'), 'Grid');
    expect(names(services)).toEqual(['Rings']);
    expect(services.stills.getState().size).toBe(0);
  });

  it('works without main', () => {
    const services = createShaderPresetServices();
    services.loadStills();
    services.save(preset('Grid'), undefined);
    expect(names(services)).toEqual(['Grid']);
  });
});

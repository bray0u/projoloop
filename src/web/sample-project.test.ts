import { describe, expect, it } from 'vitest';
import { bindingState } from '../domain/bindings';
import { presetProblems } from '../domain/launch';
import { parseProject } from '../domain/project';
import { SAMPLE_NAME, sampleProject } from './sample-project';

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('sampleProject', () => {
  const project = sampleProject();
  const [intro, chorus] = project.scenes;
  const { outputDestinations, mappingSurfaces, outputMasks } =
    project.projectionArrangement;

  it('has a made-up name', () => {
    expect(SAMPLE_NAME).toBe('Sample project');
  });

  it('is a valid project after a trip through JSON', () => {
    const copy: unknown = JSON.parse(JSON.stringify(project));

    expect(parseProject(copy)).toEqual({ ok: true, project });
  });

  it('is the same project on every call, with fixed IDs', () => {
    expect(sampleProject()).toEqual(project);
    expect(project.projectId).toMatch(UUID);
    expect(project.projectId).toBe('00000000-0000-4000-8000-000000000001');
  });

  it('needs no media file', () => {
    expect(project.media).toEqual([]);
    const sources = project.scenes.flatMap((scene) =>
      scene.layers.map((layer) => layer.source.definitionId),
    );
    expect(new Set(sources)).toEqual(
      new Set(['generated.gradient', 'generated.solid-color']),
    );
    const files = project.scenes.flatMap((scene) =>
      [...scene.layers, scene].flatMap((holder) =>
        holder.effects.map((effect) => effect.file),
      ),
    );
    expect(files.every((file) => file === undefined)).toBe(true);
  });

  it('holds two named scenes, the first with three named layers', () => {
    expect(project.scenes.map((scene) => scene.name)).toEqual([
      'Intro',
      'Chorus',
    ]);
    expect(intro?.layers.map((layer) => layer.name)).toEqual([
      'Sky',
      'Glow',
      'Rings',
    ]);
    expect(chorus?.layers.map((layer) => layer.name)).toEqual(['Pulse']);
  });

  it('holds three effects on one layer, one changed, and one on a scene', () => {
    const sky = intro?.layers[0];

    expect(sky?.effects.map((effect) => effect.definitionId)).toEqual([
      'color.hue-shift',
      'distort.pixelate',
      'distort.blur',
    ]);
    expect(sky?.effects[1]?.parameters['size']).toBe(0.02);
    expect(intro?.effects.map((effect) => effect.definitionId)).toEqual([
      'mask.vignette',
    ]);
  });

  it('holds one mask on a layer and one on an effect', () => {
    expect(intro?.layers[2]?.masks.map((mask) => mask.definitionId)).toEqual([
      'shape',
    ]);
    expect(
      intro?.layers[0]?.effects[1]?.masks.map((mask) => mask.definitionId),
    ).toEqual(['gradient']);
  });

  it('holds one audio reaction, on an input the project has', () => {
    const heard = project.scenes
      .flatMap((scene) => [...scene.layers, scene])
      .flatMap((holder) => holder.reactions)
      .filter((reaction) => reaction.input !== null);

    expect(heard).toHaveLength(1);
    expect(heard[0]?.input).toBe(project.audioInputs[0]?.id);
    expect(heard[0]?.target).toEqual({
      owner: intro?.layers[1]?.id,
      key: 'opacity',
    });
  });

  it('holds a keyboard binding and a controller with one binding, all valid', () => {
    expect(project.controllers).toMatchObject([
      { kind: 'midi', name: 'Pad controller' },
    ]);
    expect(project.bindings.map((binding) => binding.controller)).toEqual([
      'keyboard',
      project.controllers[0]?.id,
    ]);
    expect(
      project.bindings.map((binding) => bindingState(project, binding)),
    ).toEqual([{ state: 'valid' }, { state: 'valid' }]);
  });

  it('holds two named outputs with one surface each, and one output mask', () => {
    expect(outputDestinations.map((output) => output.name)).toEqual([
      'Main screen',
      'Side wall',
    ]);
    expect(
      mappingSurfaces.map((surface) => [
        surface.name,
        surface.outputDestinationId,
        surface.scene,
      ]),
    ).toEqual([
      ['Center', outputDestinations[0]?.id, intro?.id],
      ['Left panel', outputDestinations[1]?.id, chorus?.id],
    ]);
    expect(outputMasks).toMatchObject([
      { name: 'Corner cover', outputDestinationId: outputDestinations[1]?.id },
    ]);
  });

  it('holds one arrangement with clips of its scenes on its surfaces', () => {
    const scenes = new Set<string>(project.scenes.map((scene) => scene.id));
    const surfaces = new Set<string>(
      mappingSurfaces.map((surface) => surface.id),
    );

    expect(project.arrangements.map((entry) => entry.name)).toEqual([
      'Opening',
    ]);
    const clips = project.arrangements[0]?.clips ?? [];
    expect(clips).toHaveLength(5);
    expect(clips.every((clip) => scenes.has(clip.scene))).toBe(true);
    expect(new Set(clips.map((clip) => clip.surface))).toEqual(surfaces);
  });

  it('holds two show presets that can be recalled', () => {
    expect(project.showPresets.map((preset) => preset.name)).toEqual([
      'Warm up',
      'Full on',
    ]);
    expect(
      project.showPresets.flatMap((preset) => presetProblems(project, preset)),
    ).toEqual([]);
    expect(project.showPresets.map((preset) => preset.values.length)).toEqual([
      1, 1,
    ]);
  });
});

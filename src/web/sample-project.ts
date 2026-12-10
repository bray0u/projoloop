import { produce } from 'immer';
import {
  addArrangement,
  dropClips,
  renameArrangement,
} from '../domain/arrangement-edits';
import type { ArrangementId, ClipId } from '../domain/arrangements';
import { addReaction, newReaction } from '../domain/audio-edits';
import { addBinding, addControllerWithBinding } from '../domain/binding-edits';
import { KEYBOARD, newBinding, targetSpec } from '../domain/bindings';
import type { ReactionId } from '../domain/definitions/audio';
import type {
  Binding,
  BindingId,
  BindingTarget,
  Control,
  ControllerId,
} from '../domain/definitions/controls';
import { GRADIENT_DEFINITION_ID } from '../domain/definitions/gradient';
import { SOLID_COLOR_DEFINITION_ID } from '../domain/definitions/solid-color';
import {
  addLayer,
  setGradientParameter,
  setGradientStopColor,
  setLayerSetting,
  setSolidColor,
  type Edit,
} from '../domain/edits';
import { addEffect, setEffectParameter } from '../domain/effect-edits';
import {
  addMask as addOutputMask,
  addOutput,
  renameMask as renameOutputMask,
  renameOutput,
  renameSurface,
  setSurfaceScene,
} from '../domain/map-edits';
import { addMask, setMaskAmount, setMaskSetting } from '../domain/mask-edits';
import { createNewProject } from '../domain/new-project';
import { createPreset } from '../domain/preset-edits';
import {
  parseProject,
  type EffectId,
  type LayerId,
  type MaskId,
  type Project,
  type SceneId,
  type SourceId,
} from '../domain/project';
import type {
  MappingSurfaceId,
  OutputDestinationId,
  OutputMaskId,
} from '../domain/projection';
import { addScene, renameScene } from '../domain/scene-edits';
import type { ShowPresetId } from '../domain/show';
import { newGeneratedSource } from '../domain/sources';
import { stopId } from '../domain/values';

export const SAMPLE_NAME = 'Sample project';

function fixedIds(): () => string {
  let count = 0;
  return () => {
    count++;
    return `00000000-0000-4000-8000-${count.toString(16).padStart(12, '0')}`;
  };
}

function must<Value>(value: Value | undefined, what: string): Value {
  if (value === undefined) {
    throw new Error(`The sample project has no ${what}.`);
  }
  return value;
}

function applied(project: Project, edit: Edit): Project {
  const next = produce(project, (draft) => {
    edit.change(draft);
  });
  if (next === project) {
    throw new Error(`The sample edit ${edit.label} changed nothing.`);
  }
  return next;
}

export function sampleProject(): Project {
  const newId = fixedIds();
  let project = createNewProject(newId);
  const apply = (...edits: Edit[]) => {
    for (const edit of edits) project = applied(project, edit);
  };
  const bindingTo = (
    id: string,
    controller: Binding['controller'],
    control: Control,
    target: BindingTarget,
  ): Binding =>
    newBinding({
      id: id as BindingId,
      controller,
      control,
      spec: must(targetSpec(project, target), `target for ${control.type}`),
    });

  const intro = must(project.scenes[0], 'first scene');
  const sky = must(intro.layers[0], 'first layer');
  const audio = must(project.audioInputs[0], 'audio input');
  const { outputDestinations, mappingSurfaces } = project.projectionArrangement;
  const mainOutput = must(outputDestinations[0], 'first output');
  const center = must(mappingSurfaces[0], 'first surface');

  const chorusId = newId() as SceneId;
  const pulseId = newId() as LayerId;
  const pulseSourceId = newId() as SourceId;
  apply(
    renameScene(intro.id, 'Intro'),
    addScene({ scene: chorusId, layer: pulseId, source: pulseSourceId }),
    renameScene(chorusId, 'Chorus'),
    setLayerSetting(pulseId, 'name', 'Pulse'),
    setGradientParameter(pulseSourceId, 'type', 'angular'),
    setGradientStopColor(pulseSourceId, stopId('s1'), [0.6, 0.1, 0.5]),
    setGradientStopColor(pulseSourceId, stopId('s2'), [1, 0.8, 0.2]),
  );

  const glowId = newId() as LayerId;
  const glowSourceId = newId() as SourceId;
  const ringsId = newId() as LayerId;
  const ringsSourceId = newId() as SourceId;
  apply(
    setLayerSetting(sky.id, 'name', 'Sky'),
    setGradientParameter(sky.source.id, 'angle', 90),
    setGradientStopColor(sky.source.id, stopId('s1'), [0.05, 0.1, 0.4]),
    setGradientStopColor(sky.source.id, stopId('s2'), [0.95, 0.55, 0.2]),
    addLayer(
      intro.id,
      glowId,
      newGeneratedSource(SOLID_COLOR_DEFINITION_ID, glowSourceId),
    ),
    setLayerSetting(glowId, 'name', 'Glow'),
    setSolidColor(glowSourceId, [1, 0.85, 0.4]),
    setLayerSetting(glowId, 'opacity', 0.35),
    setLayerSetting(glowId, 'blend', 'screen'),
    addLayer(
      intro.id,
      ringsId,
      newGeneratedSource(GRADIENT_DEFINITION_ID, ringsSourceId),
    ),
    setLayerSetting(ringsId, 'name', 'Rings'),
    setGradientParameter(ringsSourceId, 'type', 'radial'),
    setGradientParameter(ringsSourceId, 'radius', 0.25),
    setGradientParameter(ringsSourceId, 'repeat', 'mirror'),
    setGradientStopColor(ringsSourceId, stopId('s1'), [0.1, 0.7, 0.8]),
    setGradientStopColor(ringsSourceId, stopId('s2'), [0.9, 0.2, 0.5]),
    setLayerSetting(ringsId, 'blend', 'overlay'),
  );

  const hueId = newId() as EffectId;
  const pixelate = {
    id: newId() as EffectId,
    definitionId: 'distort.pixelate',
  };
  const blurId = newId() as EffectId;
  const vignetteId = newId() as EffectId;
  apply(
    addEffect(sky.id, 'color.hue-shift', hueId, newId),
    addEffect(sky.id, pixelate.definitionId, pixelate.id, newId),
    setEffectParameter(pixelate, 'size', 0.02),
    addEffect(sky.id, 'distort.blur', blurId, newId),
    addEffect(intro.id, 'mask.vignette', vignetteId, newId),
  );

  const shape = { id: newId() as MaskId, definitionId: 'shape' };
  const fadeId = newId() as MaskId;
  apply(
    addMask(ringsId, shape.definitionId, shape.id),
    setMaskSetting(shape, 'width', 0.8),
    setMaskAmount(shape.id, 'feather', 0.2),
    addMask(pixelate.id, 'gradient', fadeId),
  );

  apply(
    addReaction(
      glowId,
      newReaction(
        newId() as ReactionId,
        { owner: glowId, key: 'opacity' },
        audio.id,
      ),
    ),
  );

  const sideOutputId = newId() as OutputDestinationId;
  const leftPanelId = newId() as MappingSurfaceId;
  const coverId = newId() as OutputMaskId;
  apply(
    renameOutput(mainOutput.id, 'Main screen'),
    renameSurface(center.id, 'Center'),
    addOutput(sideOutputId, leftPanelId),
    renameOutput(sideOutputId, 'Side wall'),
    renameSurface(leftPanelId, 'Left panel'),
    setSurfaceScene(leftPanelId, chorusId),
    addOutputMask(sideOutputId, coverId, [
      [0, 0],
      [0.3, 0],
      [0, 0.3],
    ]),
    renameOutputMask(coverId, 'Corner cover'),
  );

  const openingId = newId() as ArrangementId;
  const drop = (scene: SceneId, start: number, ...surfaces: string[]) =>
    dropClips(openingId, { surfaces, scene, start }, () => newId() as ClipId);
  apply(
    addArrangement(openingId),
    renameArrangement(openingId, 'Opening'),
    drop(intro.id, 0, center.id, leftPanelId),
    drop(chorusId, 16, center.id),
    drop(chorusId, 32, leftPanelId),
    drop(intro.id, 48, center.id),
  );

  const glowOpacity = {
    kind: 'setting',
    owner: glowId,
    key: 'opacity',
  } as const;
  const preset = (name: string, scene: SceneId, value: number) =>
    createPreset({
      id: newId() as ShowPresetId,
      name,
      destinations: [mainOutput.id, sideOutputId],
      surfaces: [
        { id: center.id, scene },
        { id: leftPanelId, scene },
      ],
      values: [{ target: glowOpacity, value }],
    });
  apply(preset('Warm up', intro.id, 0.2), preset('Full on', chorusId, 0.8));

  apply(
    addBinding(
      bindingTo(
        newId(),
        KEYBOARD,
        { type: 'key', code: 'KeyB' },
        { kind: 'blackout' },
      ),
    ),
  );
  const padsId = newId() as ControllerId;
  apply(
    addControllerWithBinding(
      { id: padsId, kind: 'midi', name: 'Pad controller' },
      bindingTo(
        newId(),
        padsId,
        { type: 'cc', channel: 1, number: 21 },
        { kind: 'setting', owner: blurId, key: 'amount' },
      ),
    ),
  );

  const result = parseProject(project);
  if (!result.ok) {
    throw new Error(
      `The sample project is not valid: ${result.reasons.join(' ')}`,
    );
  }
  return result.project;
}

import {
  GRADIENT_DEFINITION_ID,
  GRADIENT_DEFINITION_VERSION,
  defaultGradientParameters,
} from './definitions/gradient';
import { defaultBeatClock, MAIN_AUDIO_NAME } from './definitions/audio';
import {
  SCHEMA_VERSION,
  parseProject,
  type Layer,
  type LayerId,
  type Project,
  type SourceId,
} from './project';
import { defaultArrangement } from './projection';
import { newTimeline } from './timeline';
import { LAYER_DEFAULTS } from './edits';

export function gradientLayer(id: LayerId, sourceId: SourceId): Layer {
  return {
    id,
    name: 'Layer 1',
    source: {
      id: sourceId,
      definitionId: GRADIENT_DEFINITION_ID,
      definitionVersion: GRADIENT_DEFINITION_VERSION,
      parameters: defaultGradientParameters(),
    },
    effects: [],
    masks: [],
    ...LAYER_DEFAULTS,
    reactions: [],
  };
}

export function createNewProject(generateId: () => string): Project {
  const projectId = generateId();
  const sceneId = generateId();
  const project = {
    schemaVersion: SCHEMA_VERSION,
    projectId,
    scenes: [
      {
        id: sceneId,
        name: 'Scene 1',
        layers: [
          gradientLayer(generateId() as LayerId, generateId() as SourceId),
        ],
        timeline: newTimeline(),
      },
    ],
    media: [],
    audioInputs: [{ id: generateId(), name: MAIN_AUDIO_NAME, gain: 0 }],
    beatClock: defaultBeatClock(),
    controllers: [],
    bindings: [],
  };
  const result = parseProject({
    ...project,
    projectionArrangement: defaultArrangement(
      {
        destination: generateId(),
        surface: generateId(),
      },
      sceneId,
    ),
  });
  if (!result.ok) {
    throw new Error(`Could not create a project: ${result.reasons.join(' ')}`);
  }
  return result.project;
}

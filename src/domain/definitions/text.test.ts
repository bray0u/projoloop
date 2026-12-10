import { describe, expect, it } from 'vitest';
import { addLayer, setTextParameter, showTextPreview } from '../edits';
import type { LayerId } from '../layer-id';
import { createNewProject } from '../new-project';
import { isSource, type SourceId } from '../project';
import { createProjectStore } from '../project-store';
import { newGeneratedSource } from '../sources';
import { sequentialIds } from '../test-ids';
import { trialProject } from '../trial';
import {
  defaultTextParameters,
  TEXT_DEFINITION_ID,
  TEXT_PREVIEW_SOURCE_ID,
  textParametersSchema,
} from './text';

const id = '00000000-0000-4000-8000-000000000001' as SourceId;

const takes = (change: object) =>
  textParametersSchema.safeParse({ ...defaultTextParameters(), ...change })
    .success;

describe('Text source', () => {
  it('starts as white text in the app’s font, centered', () => {
    expect(defaultTextParameters()).toEqual({
      text: 'Text',
      font: { from: 'app' },
      bold: false,
      italic: false,
      size: 0.12,
      align: 'center',
      lineSpacing: 1,
      color: [1, 1, 1, 1],
    });
  });

  it('is a generated source a project can hold', () => {
    const source = newGeneratedSource(TEXT_DEFINITION_ID, id);
    expect(isSource(source)).toBe(true);
  });

  it('keeps a font by its name: installed, or a file of the fonts folder', () => {
    expect(takes({ font: { from: 'installed', family: 'Arial' } })).toBe(true);
    expect(takes({ font: { from: 'added', file: 'Bebas Neue.TTF' } })).toBe(
      true,
    );
  });

  it.each(['../a.ttf', 'sub/a.ttf', 'sub\\a.ttf', 'a.exe', '.ttf', ''])(
    'refuses the font file %j',
    (file) => {
      expect(takes({ font: { from: 'added', file } })).toBe(false);
    },
  );

  it('refuses a size, a spacing or an alignment out of its choices', () => {
    expect(takes({ size: 0 })).toBe(false);
    expect(takes({ size: 1.01 })).toBe(false);
    expect(takes({ lineSpacing: 0.4 })).toBe(false);
    expect(takes({ lineSpacing: 3.1 })).toBe(false);
    expect(takes({ align: 'justify' })).toBe(false);
    expect(takes({ font: { from: 'installed', family: '' } })).toBe(false);
  });

  it('holds several lines, and may be empty', () => {
    expect(takes({ text: 'one\ntwo' })).toBe(true);
    expect(takes({ text: '' })).toBe(true);
    expect(takes({ text: 'x'.repeat(2001) })).toBe(false);
  });

  it('keeps the preview’s source ID out of a stored project, not out of a trial', () => {
    const ids = sequentialIds();
    const store = createProjectStore(createNewProject(ids));
    const scene = () => store.getState().project.scenes[0]!;
    const add = (sourceId: string) =>
      store.commit(
        addLayer(
          scene().id,
          ids() as LayerId,
          newGeneratedSource(TEXT_DEFINITION_ID, sourceId as SourceId),
        ),
      );
    expect(add(TEXT_PREVIEW_SOURCE_ID)).toMatchObject({
      ok: false,
      reasons: ['Scene 1: Layer 2 uses a source ID kept for the preview.'],
    });
    const own = ids();
    expect(add(own).ok).toBe(true);
    const { project } = store.getState();
    const tried = trialProject(project, showTextPreview(own as SourceId));
    expect(tried.scenes[0]!.layers.at(-1)!.source.id).toBe(
      TEXT_PREVIEW_SOURCE_ID,
    );
  });

  it('is set one parameter at a time', () => {
    const source = newGeneratedSource(TEXT_DEFINITION_ID, id);
    const project = { scenes: [{ layers: [{ source }] }] };
    setTextParameter(id, 'size', 0.5).change(project as never);
    expect(source.parameters).toEqual({
      ...defaultTextParameters(),
      size: 0.5,
    });
  });
});

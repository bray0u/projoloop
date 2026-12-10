import { describe, expect, it } from 'vitest';
import { pickSpecs } from './pick';

const ALL = [
  'app',
  'audio',
  'color-picker',
  'column-borders',
  'effects',
  'map',
  'masks',
  'projects',
  'stress',
  'theme',
  'timeline',
];

describe('pickSpecs', () => {
  it('runs Prepare’s specs for a change to Layers or the Inspector', () => {
    expect(
      pickSpecs(
        [
          'src/renderer/styles/views/layers.css',
          'src/renderer/scene/SceneView.tsx',
        ],
        ALL,
      ),
    ).toEqual({ specs: ['app', 'column-borders', 'effects'], unknown: [] });
  });

  it('runs the backups spec for the backup store, the comparison and the dialog', () => {
    for (const file of [
      'src/main/backup-host.ts',
      'src/domain/backups.ts',
      'src/domain/project-changes.ts',
      'src/renderer/backups/RestoreBackupDialog.tsx',
      'src/renderer/styles/views/backups.css',
    ]) {
      expect(pickSpecs([file], [...ALL, 'backups']).specs).toContain('backups');
    }
  });

  it('runs every spec that clicks in Settings > Remote for a change to that section (290)', () => {
    for (const file of [
      'src/renderer/settings/RemoteSection.tsx',
      'src/renderer/controllers/OscPanel.tsx',
    ]) {
      expect(
        pickSpecs([file], [...ALL, 'controls', 'remote', 'shader']).specs,
      ).toEqual(expect.arrayContaining(['controls', 'shader']));
    }
  });

  it('runs the shader spec for the pasted shader files only', () => {
    const picked = (file: string) => pickSpecs([file], [...ALL, 'shader']);
    for (const file of [
      'src/runtime/shader-runner.ts',
      'src/runtime/shader-noise.ts',
      'src/runtime/shader-frame.ts',
      'src/domain/shader-box-edits.ts',
      'src/domain/shader-code.ts',
      'src/domain/shader-declarations.ts',
      'src/domain/shader-variables.ts',
      'src/domain/shader-edits.ts',
      'src/renderer/scene/inspector/ShaderVariables.tsx',
      'src/domain/definitions/shader.ts',
      'src/renderer/shader-guard.ts',
      'src/renderer/scene/shader-limit.ts',
      'src/renderer/scene/inspector/ShaderSettings.tsx',
      'src/renderer/ui/CodeBox.tsx',
    ]) {
      expect(picked(file).specs).toContain('shader');
      expect(picked(file).unknown).toEqual([]);
    }
    expect(picked('src/runtime/effect-shader.ts').specs).not.toContain(
      'shader',
    );
    expect(picked('src/runtime/shaders.ts').specs).not.toContain('shader');
  });

  it('adds the specs of every rule a file matches', () => {
    expect(
      pickSpecs(['src/renderer/scene/inspector/MaskList.tsx'], ALL).specs,
    ).toEqual(['app', 'column-borders', 'effects', 'masks', 'timeline']);
  });

  it('runs a changed spec, and every spec for a changed helper', () => {
    expect(pickSpecs(['e2e/map.spec.ts'], ALL).specs).toEqual(['map']);
    expect(pickSpecs(['e2e\\launch.ts'], ALL).specs).toEqual(ALL.sort());
    expect(pickSpecs(['e2e/pick.test.ts', 'e2e/pick.ts'], ALL).specs).toEqual(
      [],
    );
  });

  it('runs nothing for tasks, docs, scripts, a unit test or its helpers, and a domain module', () => {
    expect(
      pickSpecs(
        [
          'src/renderer/scene/Masks.test.tsx',
          'src/renderer/test-kit.tsx',
          'tasks/INDEX.md',
          'docs/features/masks.md',
          'scripts/look.mjs',
          'src/domain/edits.ts',
        ],
        ALL,
      ),
    ).toEqual({ specs: [], unknown: [] });
    expect(pickSpecs(['src/domain/project.ts'], ALL).specs).toEqual([
      'projects',
    ]);
  });

  it('runs nothing for the interface as a page: its build has its own check', () => {
    expect(pickSpecs(['src/web/main.tsx', 'src/web/install.ts'], ALL)).toEqual({
      specs: [],
      unknown: [],
    });
  });

  it('lists an app file no rule knows, and leaves out a spec not in the list', () => {
    expect(pickSpecs(['src/renderer/new-thing.ts'], ALL)).toEqual({
      specs: [],
      unknown: ['src/renderer/new-thing.ts'],
    });
    expect(
      pickSpecs(['src/renderer/run/RunView.tsx'], ['run', 'app']).specs,
    ).toEqual(['run']);
  });
});

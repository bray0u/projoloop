import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setGradientParameter } from '../domain/edits';
import { createNewProject } from '../domain/new-project';
import type { Project } from '../domain/project';
import { createProjectStore } from '../domain/project-store';
import { sequentialIds } from '../domain/test-ids';
import {
  createProjectFolder,
  describeWriteError,
  PROJECT_FILE,
  readProjectFolder,
  writeProjectFile,
} from './project-files';

let parent: string;

beforeEach(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-test-'));
});

afterEach(async () => {
  await rm(parent, { recursive: true, force: true });
});

const newProject = () => createNewProject(sequentialIds());

function turned(project: Project, degrees: number): Project {
  const store = createProjectStore(project);
  const source = project.scenes[0]!.layers[0]!.source;
  store.commit(setGradientParameter(source.id, 'angle', degrees));
  return store.getState().project;
}

describe('createProjectFolder', () => {
  it('creates the folder with project.json only, readable as the same project', async () => {
    const folder = path.join(parent, 'My Show');
    const project = newProject();
    await expect(createProjectFolder(folder, project)).resolves.toEqual({
      ok: true,
    });
    expect(await readdir(folder)).toEqual([PROJECT_FILE]);
    await expect(readProjectFolder(folder)).resolves.toEqual({
      ok: true,
      project,
    });
  });

  it('writes readable JSON, two-space indented, ending with a new line', async () => {
    const folder = path.join(parent, 'My Show');
    await createProjectFolder(folder, newProject());
    const text = await readFile(path.join(folder, PROJECT_FILE), 'utf8');
    expect(text).toMatch(/^\{\n {2}"schemaVersion": 1,\n {2}"projectId": "/);
    expect(text.endsWith('}\n')).toBe(true);
  });

  it('refuses a folder that already exists and leaves it alone', async () => {
    const folder = path.join(parent, 'My Show');
    await mkdir(folder);
    await writeFile(path.join(folder, 'notes.txt'), 'mine');
    await expect(createProjectFolder(folder, newProject())).resolves.toEqual({
      ok: false,
      reason:
        'A folder named My Show already exists there. Choose another name.',
    });
    expect(await readdir(folder)).toEqual(['notes.txt']);
  });

  it('makes the folders on the way that do not exist yet', async () => {
    const folder = path.join(parent, 'Festival', '2027', 'My Show');
    await expect(createProjectFolder(folder, newProject())).resolves.toEqual({
      ok: true,
    });
    expect(await readdir(folder)).toEqual([PROJECT_FILE]);
  });

  it('reports a place on the way that is a file', async () => {
    await writeFile(path.join(parent, 'notes'), '');
    const folder = path.join(parent, 'notes', 'My Show');
    const result = await createProjectFolder(folder, newProject());
    expect(result.ok).toBe(false);
  });
});

describe('writeProjectFile', () => {
  it('replaces project.json and leaves no temporary file behind', async () => {
    const folder = path.join(parent, 'My Show');
    const project = newProject();
    await createProjectFolder(folder, project);
    const next = turned(project, 90);
    await expect(writeProjectFile(folder, next)).resolves.toEqual({ ok: true });
    expect(await readdir(folder)).toEqual([PROJECT_FILE]);
    await expect(readProjectFolder(folder)).resolves.toEqual({
      ok: true,
      project: next,
    });
  });

  it('keeps the last valid file when the folder is gone', async () => {
    const folder = path.join(parent, 'My Show');
    await createProjectFolder(folder, newProject());
    await rm(folder, { recursive: true });
    await expect(writeProjectFile(folder, newProject())).resolves.toEqual({
      ok: false,
      reason: 'The folder can no longer be found.',
    });
  });
});

describe('readProjectFolder', () => {
  async function folderWith(content: string): Promise<string> {
    const folder = path.join(parent, 'Broken');
    await mkdir(folder);
    await writeFile(path.join(folder, PROJECT_FILE), content);
    return folder;
  }

  it('rejects a folder without project.json', async () => {
    await expect(readProjectFolder(parent)).resolves.toEqual({
      ok: false,
      reasons: [
        'This folder has no project.json, so it is not a Projoloop project.',
      ],
    });
  });

  it('reports a project.json that cannot be read', async () => {
    const folder = path.join(parent, 'Odd');
    await mkdir(path.join(folder, PROJECT_FILE), { recursive: true });
    await expect(readProjectFolder(folder)).resolves.toEqual({
      ok: false,
      reasons: ['project.json could not be read.'],
    });
  });

  it('rejects a file that is not JSON and does not change it', async () => {
    const folder = await folderWith('{ not json');
    await expect(readProjectFolder(folder)).resolves.toEqual({
      ok: false,
      reasons: ['project.json is damaged: it is not valid JSON.'],
    });
    expect(await readFile(path.join(folder, PROJECT_FILE), 'utf8')).toBe(
      '{ not json',
    );
  });

  it('rejects a project from another schema version with the reason', async () => {
    const folder = await folderWith(
      JSON.stringify({ ...newProject(), schemaVersion: 99 }),
    );
    const result = await readProjectFolder(folder);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.reasons[0]).toMatch(/schema version 99/);
  });

  it('rejects a project the schema refuses, with every reason', async () => {
    const project = newProject();
    const folder = await folderWith(
      JSON.stringify({ ...project, scenes: [{ id: 'x' }] }),
    );
    const result = await readProjectFolder(folder);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.reasons.length).toBeGreaterThan(1);
  });
});

describe('describeWriteError', () => {
  it.each([
    ['EACCES', 'Projoloop is not allowed to write to this folder.'],
    ['EPERM', 'Projoloop is not allowed to write to this folder.'],
    ['EROFS', 'This location is read-only.'],
    ['ENOSPC', 'The disk is full.'],
    ['ENOENT', 'The folder can no longer be found.'],
    ['EBUSY', 'The file could not be written.'],
  ])('%s says: %s', (code, reason) => {
    expect(describeWriteError(Object.assign(new Error(code), { code }))).toBe(
      reason,
    );
  });

  it('describes anything else as a plain failure', () => {
    expect(describeWriteError('weird')).toBe('The file could not be written.');
  });
});

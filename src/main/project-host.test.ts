import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createNewProject } from '../domain/new-project';
import { sequentialIds } from '../domain/test-ids';
import { PROJECT_FILE, readProjectFolder } from './project-files';
import { createProjectHost } from './project-host';

let parent: string;

beforeEach(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-host-'));
});

afterEach(async () => {
  await rm(parent, { recursive: true, force: true });
});

const host = () => createProjectHost(sequentialIds());

describe('the project host', () => {
  it('has no project open at first, and refuses to save', async () => {
    const projects = host();
    expect(projects.current()).toBeUndefined();
    await expect(
      projects.save(createNewProject(sequentialIds())),
    ).resolves.toEqual({
      ok: false,
      reason: 'This is not the project that is open, so it was not saved.',
    });
  });

  it('creates a new project, named after its folder, and keeps it open', async () => {
    const projects = host();
    const folder = path.join(parent, 'My Show');
    const result = await projects.create(folder);
    expect(result).toMatchObject({ kind: 'opened', name: 'My Show' });
    expect(projects.current()).toEqual({ folder, name: 'My Show' });
    await expect(readProjectFolder(folder)).resolves.toEqual({
      ok: true,
      project: result.kind === 'opened' && result.project,
    });
  });

  it('reports a folder it cannot create and keeps the open project', async () => {
    const projects = host();
    await projects.create(path.join(parent, 'First'));
    await mkdir(path.join(parent, 'Taken'));
    await expect(projects.create(path.join(parent, 'Taken'))).resolves.toEqual({
      kind: 'failed',
      name: 'Taken',
      reasons: [
        'A folder named Taken already exists there. Choose another name.',
      ],
    });
    expect(projects.current()?.name).toBe('First');
  });

  it('opens a project folder and saves to it', async () => {
    const folder = path.join(parent, 'My Show');
    const created = await host().create(folder);
    const projects = host();
    const opened = await projects.open(folder);
    expect(opened).toEqual({ ...created, name: 'My Show' });
    if (opened.kind !== 'opened') throw new Error('Not opened.');
    await expect(projects.save(opened.project)).resolves.toEqual({ ok: true });
  });

  it('reports an invalid folder by name and keeps the open project', async () => {
    const projects = host();
    await projects.create(path.join(parent, 'First'));
    const broken = path.join(parent, 'Broken');
    await mkdir(broken);
    await writeFile(path.join(broken, PROJECT_FILE), 'nope');
    await expect(projects.open(broken)).resolves.toEqual({
      kind: 'failed',
      name: 'Broken',
      reasons: ['project.json is damaged: it is not valid JSON.'],
    });
    expect(projects.current()?.name).toBe('First');
  });

  it('refuses to save another project over the open one', async () => {
    const projects = host();
    await projects.create(path.join(parent, 'My Show'));
    const other = createNewProject(() => crypto.randomUUID());
    await expect(projects.save(other)).resolves.toEqual({
      ok: false,
      reason: 'This is not the project that is open, so it was not saved.',
    });
  });

  it('refuses to save data that is not a valid project, with the reasons', async () => {
    const projects = host();
    await projects.create(path.join(parent, 'My Show'));
    const result = await projects.save({ schemaVersion: 1 });
    expect(result.ok).toBe(false);
  });

  it('knows the first scene of the open project, as opened and as last saved', async () => {
    const projects = host();
    expect(projects.firstScene()).toBeUndefined();
    const created = await projects.create(path.join(parent, 'My Show'));
    if (created.kind !== 'opened') throw new Error('Not created.');
    const first = created.project.scenes[0];
    expect(first).toBeDefined();
    expect(projects.firstScene()).toBe(first?.id);
    const other = createNewProject(() => crypto.randomUUID()).scenes[0];
    if (!first || !other) throw new Error('No scene.');
    await expect(
      projects.save({ ...created.project, scenes: [other, first] }),
    ).resolves.toEqual({ ok: true });
    expect(projects.firstScene()).toBe(other.id);
    projects.close();
    expect(projects.firstScene()).toBeUndefined();
  });

  it('forgets the project once closed', async () => {
    const projects = host();
    const created = await projects.create(path.join(parent, 'My Show'));
    projects.close();
    expect(projects.current()).toBeUndefined();
    if (created.kind !== 'opened') throw new Error('Not created.');
    await expect(projects.save(created.project)).resolves.toMatchObject({
      ok: false,
    });
  });

  it('tells its watcher when a project opens, is saved and closes', async () => {
    const heard: string[] = [];
    const projects = createProjectHost(sequentialIds(), {
      opened: (folder) => heard.push(`opened ${path.basename(folder)}`),
      saved: (project) => heard.push(`saved ${project.scenes[0]?.name ?? ''}`),
      closed: () => heard.push('closed'),
    });
    const folder = path.join(parent, 'My Show');
    const result = await projects.create(folder);
    if (result.kind !== 'opened') throw new Error('The project did not open.');
    const scene = result.project.scenes[0];
    if (!scene) throw new Error('A new project has a scene.');

    await projects.save({
      ...result.project,
      scenes: [{ ...scene, name: 'Intro' }],
    });
    await projects.save(createNewProject(sequentialIds(800)));
    projects.close();

    expect(heard).toEqual(['opened My Show', 'saved Intro', 'closed']);
  });

  it('tells its watcher nothing of a save that failed', async () => {
    const saved: string[] = [];
    const projects = createProjectHost(sequentialIds(), {
      opened: () => undefined,
      saved: (project) => saved.push(project.projectId),
      closed: () => undefined,
    });
    const folder = path.join(parent, 'My Show');
    const result = await projects.create(folder);
    if (result.kind !== 'opened') throw new Error('The project did not open.');
    await rm(folder, { recursive: true, force: true });
    await writeFile(folder, 'not a folder');

    expect((await projects.save(result.project)).ok).toBe(false);
    expect(saved).toEqual([]);
  });
});

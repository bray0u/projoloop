import path from 'node:path';
import type { WriteResult } from '../domain/autosave';
import type { OpenResult } from '../domain/bridge';
import { createNewProject } from '../domain/new-project';
import { parseProject, type Project, type ProjectId } from '../domain/project';
import { text } from '../domain/strings';
import {
  createProjectFolder,
  readProjectFolder,
  writeProjectFile,
} from './project-files';

export interface OpenProject {
  folder: string;
  name: string;
}

export interface ProjectHost {
  current(): OpenProject | undefined;
  currentId(): ProjectId | undefined;
  firstScene(): string | undefined;
  create(folder: string): Promise<OpenResult>;
  open(folder: string): Promise<OpenResult>;
  save(input: unknown): Promise<WriteResult>;
  close(): void;
}

export interface ProjectWatch {
  opened(folder: string, project: Project): void;
  saved(project: Project): void;
  closed(): void;
}

const NO_WATCH: ProjectWatch = {
  opened: () => undefined,
  saved: () => undefined,
  closed: () => undefined,
};

function firstSceneOf(project: Project): string | undefined {
  return project.scenes[0]?.id;
}

function savable<T extends { projectId: ProjectId }>(
  input: unknown,
  open: T | undefined,
): { ok: true; project: Project; into: T } | { ok: false; reason: string } {
  const checked = parseProject(input);
  if (!checked.ok) return { ok: false, reason: checked.reasons.join(' ') };
  if (open === undefined || checked.project.projectId !== open.projectId) {
    return { ok: false, reason: text('files.other-project') };
  }
  return { ok: true, project: checked.project, into: open };
}

export function createProjectHost(
  generateId: () => string,
  watch: ProjectWatch = NO_WATCH,
): ProjectHost {
  let open:
    | (OpenProject & { projectId: ProjectId; firstScene: string | undefined })
    | undefined;

  function opened(folder: string, project: Project): OpenResult {
    const name = path.basename(folder);
    open = {
      folder,
      name,
      projectId: project.projectId,
      firstScene: firstSceneOf(project),
    };
    watch.opened(folder, project);
    return { kind: 'opened', name, project };
  }

  const failed = (folder: string, reasons: string[]): OpenResult => ({
    kind: 'failed',
    name: path.basename(folder),
    reasons,
  });

  return {
    current: () => open && { folder: open.folder, name: open.name },
    currentId: () => open?.projectId,
    firstScene: () => open?.firstScene,
    async create(folder) {
      const project = createNewProject(generateId);
      const result = await createProjectFolder(folder, project);
      return result.ok
        ? opened(folder, project)
        : failed(folder, [result.reason]);
    },
    async open(folder) {
      const result = await readProjectFolder(folder);
      return result.ok
        ? opened(folder, result.project)
        : failed(folder, result.reasons);
    },
    async save(input) {
      const checked = savable(input, open);
      if (!checked.ok) return checked;
      const { project, into } = checked;
      into.firstScene = firstSceneOf(project);
      const written = await writeProjectFile(into.folder, project);
      if (written.ok) watch.saved(project);
      return written;
    },
    close() {
      open = undefined;
      watch.closed();
    },
  };
}

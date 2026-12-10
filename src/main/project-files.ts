import { mkdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import type { WriteResult } from '../domain/autosave';
import { parseProject, projectFileText, type Project } from '../domain/project';
import { text, type StringId } from '../domain/strings';
import { writeFileSafely } from './safe-write';

export async function isFolder(folder: string): Promise<boolean> {
  try {
    return (await stat(folder)).isDirectory();
  } catch {
    return false;
  }
}

export const PROJECT_FILE = 'project.json';

export type ReadResult =
  { ok: true; project: Project } | { ok: false; reasons: string[] };

function errorCode(error: unknown): unknown {
  return typeof error === 'object' && error !== null && 'code' in error
    ? error.code
    : undefined;
}

const WRITE_ERRORS: Record<string, StringId> = {
  EACCES: 'files.denied',
  EPERM: 'files.denied',
  EROFS: 'files.readonly',
  ENOSPC: 'files.full',
  ENOENT: 'files.gone',
};

export function describeWriteError(error: unknown): string {
  const code = errorCode(error);
  const id = typeof code === 'string' ? WRITE_ERRORS[code] : undefined;
  return text(id ?? 'files.failed');
}

export async function readProjectFolder(folder: string): Promise<ReadResult> {
  let content: string;
  try {
    content = await readFile(path.join(folder, PROJECT_FILE), 'utf8');
  } catch (error) {
    const id =
      errorCode(error) === 'ENOENT' ? 'files.missing' : 'files.unreadable';
    return { ok: false, reasons: [text(id)] };
  }
  let data: unknown;
  try {
    data = JSON.parse(content);
  } catch {
    return { ok: false, reasons: [text('files.damaged')] };
  }
  return parseProject(data);
}

export async function writeProjectFile(
  folder: string,
  project: Project,
): Promise<WriteResult> {
  try {
    await writeFileSafely(folder, PROJECT_FILE, projectFileText(project));
    return { ok: true };
  } catch (error) {
    return { ok: false, reason: describeWriteError(error) };
  }
}

export async function createProjectFolder(
  folder: string,
  project: Project,
): Promise<WriteResult> {
  try {
    await mkdir(path.dirname(folder), { recursive: true });
    await mkdir(folder);
  } catch (error) {
    const reason =
      errorCode(error) === 'EEXIST'
        ? text('files.exists', { name: path.basename(folder) })
        : describeWriteError(error);
    return { ok: false, reason };
  }
  return writeProjectFile(folder, project);
}

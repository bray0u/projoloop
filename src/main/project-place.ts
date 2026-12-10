import { stat } from 'node:fs/promises';
import path from 'node:path';
import type { PlaceCheck, PlaceProblem, ProjectPlace } from '../domain/bridge';
import { text } from '../domain/strings';

const FORBIDDEN = /[\\/:*?"<>|]/;

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;

export function nameProblem(name: string): PlaceProblem | undefined {
  const trimmed = name.trim();
  if (trimmed === '') return { kind: 'empty' };
  const character = FORBIDDEN.exec(trimmed)?.[0];
  if (character !== undefined) return { kind: 'character', character };
  if (trimmed.endsWith('.')) return { kind: 'end' };
  const device = RESERVED.exec(trimmed)?.[1];
  if (device !== undefined) return { kind: 'reserved', name: device };
  return undefined;
}

function cleanLocation(location: string): string {
  return location.trim().replace(/^"(.*)"$/, '$1');
}

function isFullPath(location: string): boolean {
  if (process.platform !== 'win32') return path.isAbsolute(location);
  return /^([a-z]:[\\/]|[\\/]{2}[^\\/]+[\\/][^\\/]+)/i.test(location);
}

type Found = 'folder' | 'other' | 'none';

async function whatIsAt(place: string): Promise<Found> {
  try {
    return (await stat(place)).isDirectory() ? 'folder' : 'other';
  } catch {
    return 'none';
  }
}

async function canMake(location: string): Promise<boolean> {
  const parent = path.dirname(location);
  if (parent === location) return false;
  const found = await whatIsAt(parent);
  return found === 'none' ? canMake(parent) : found === 'folder';
}

async function locationState(
  location: string,
): Promise<'there' | 'make' | 'unreachable'> {
  const found = await whatIsAt(location);
  if (found === 'folder') return 'there';
  if (found === 'none' && (await canMake(location))) return 'make';
  return 'unreachable';
}

export async function checkPlace(place: ProjectPlace): Promise<PlaceCheck> {
  const problem = nameProblem(place.name);
  if (problem) return { ok: false, problem };
  const typed = cleanLocation(place.location);
  if (!isFullPath(typed)) return { ok: false, problem: { kind: 'location' } };
  const location = path.normalize(typed);
  const state = await locationState(location);
  if (state === 'unreachable')
    return { ok: false, problem: { kind: 'unreachable' } };
  const name = place.name.trim();
  const folder = path.join(location, name);
  if (state === 'there' && (await whatIsAt(folder)) !== 'none')
    return { ok: false, problem: { kind: 'exists', name } };
  return { ok: true, folder, makesLocation: state === 'make' };
}

async function projectsFolder(
  lastFolder: string | undefined,
  documents: string,
): Promise<string> {
  if (lastFolder !== undefined) {
    const parent = path.dirname(lastFolder);
    if ((await whatIsAt(parent)) === 'folder') return parent;
  }
  return path.join(documents, 'Projoloop');
}

export async function openFrom(
  lastFolder: string | undefined,
  documents: string,
): Promise<string> {
  const folder = await projectsFolder(lastFolder, documents);
  return (await whatIsAt(folder)) === 'folder' ? folder : documents;
}

export async function firstPlace(
  lastFolder: string | undefined,
  documents: string,
): Promise<ProjectPlace> {
  const location = await projectsFolder(lastFolder, documents);
  const base = text('dialog.new.default');
  let name = base;
  for (
    let count = 2;
    (await whatIsAt(path.join(location, name))) !== 'none';
    count++
  )
    name = `${base} ${String(count)}`;
  return { name, location };
}

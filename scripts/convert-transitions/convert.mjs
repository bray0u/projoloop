import { constants } from 'node:fs';
import { copyFile, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

/** @typedef {{ kind: string, beats: number }} Old */
/** @typedef {Record<string, unknown>} Json */

const SHORTEST = 0.25;

/** @param {Old} old */
function sides({ kind, beats }) {
  if (kind === 'crossfade') {
    return { start: { kind, beats }, end: { kind: 'cut', beats } };
  }
  if (kind === 'black') {
    const half = Math.max(SHORTEST, beats / 2);
    return {
      start: { kind: 'fade', beats: half },
      end: { kind: 'fade', beats: half },
    };
  }
  return { start: { kind: 'cut', beats }, end: { kind: 'cut', beats } };
}

/** @param {Json} clip */
function withoutOwn(clip) {
  const next = { ...clip };
  delete next['transition'];
  return next;
}

const LONGEST_SECONDS = 30;

/**
 * @param {Json} clip
 * @param {boolean} inBeats
 */
function withLengths(clip, inBeats) {
  const own = /** @type {Record<string, Json> | undefined} */ (
    clip['transitions']
  );
  if (!own) return clip;
  /** @type {Record<string, Json>} */
  const sides = {};
  for (const [side, value] of Object.entries(own)) {
    if (!('beats' in value)) {
      sides[side] = value;
      continue;
    }
    const beats = /** @type {number} */ (value['beats']);
    sides[side] = {
      kind: value['kind'],
      length: inBeats ? beats : Math.min(beats, LONGEST_SECONDS),
    };
  }
  return { ...clip, transitions: sides };
}

/**
 * @param {Json} project
 * @returns {Json}
 */
export function converted(project) {
  /** @type {Json} */
  const next = {};
  for (const [key, value] of Object.entries(project)) {
    if (key === 'transition') {
      next['transitions'] = sides(/** @type {Old} */ (value));
    } else if (key === 'arrangements') {
      const arrangements = /** @type {(Json & { clips: Json[] })[]} */ (value);
      next[key] = arrangements.map((arrangement) => ({
        ...arrangement,
        clips: arrangement.clips.map((clip) =>
          withLengths(withoutOwn(clip), arrangement['unit'] === 'bars'),
        ),
      }));
    } else {
      next[key] = value;
    }
  }
  return next;
}

/** @param {string} given */
async function convertFile(given) {
  const isFolder = (await stat(given)).isDirectory();
  const file = isFolder ? path.join(given, 'project.json') : given;
  /** @type {unknown} */
  const read = JSON.parse(await readFile(file, 'utf8'));
  const before = /** @type {Json} */ (read);
  const after = converted(before);
  if (JSON.stringify(before) === JSON.stringify(after)) {
    console.log(`already converted: ${file}`);
    return;
  }
  await copyFile(
    file,
    `${file}.before-transitions`,
    constants.COPYFILE_EXCL,
  ).catch(() => copyFile(file, `${file}.before-lengths`));
  await writeFile(file, `${JSON.stringify(after, null, 2)}\n`);
  console.log(`converted: ${file}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const given = process.argv.slice(2);
  if (given.length === 0) {
    console.error('Give one or more project folders.');
    process.exit(1);
  }
  for (const entry of given) await convertFile(entry);
}

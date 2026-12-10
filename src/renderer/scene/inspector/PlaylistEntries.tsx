import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import type { MediaApi } from '../../../domain/bridge';
import {
  STILL_SECONDS_RANGE,
  type EntryId,
  type Media,
} from '../../../domain/definitions/media';
import {
  lastPlayed,
  movePlaylistEntry,
  removePlaylistEntry,
  setEntrySkip,
  setPlaylistSeconds,
} from '../../../domain/edits';
import { withSkipped } from '../../media/playlist-order';
import { EntryValues } from './EntryValues';
import { useLocate, useMissing } from './Locate';
import type { Project, Source } from '../../../domain/project';
import type { CommitResult, ProjectStore } from '../../../domain/project-store';
import { text } from '../../../domain/strings';
import { movedTo } from '../layer-drag';
import type { MediaRuntime } from '../../media/media-runtime';
import type { PlaylistNow } from '../../media/players';
import { ButtonGroup, type GroupAction } from '../../ui/ButtonGroup';
import { Collapsible } from '../../ui/Collapsible';
import { useFold } from '../../ui/folds';
import {
  AddNextIcon,
  DeleteIcon,
  MissingIcon,
  PlayIcon,
  ShuffleIcon,
  SkipIcon,
  UnqueueIcon,
} from '../../ui/icons';
import { keyPlace, useRowDrag, type RowGrip } from '../../ui/row-drag';
import { tipPlace } from '../../ui/Tooltip';
import { NumberField } from '../../ui/ValueField';
import { Grip } from '../../ui/Grip';
import { rowDeleteKey } from '../../ui/two-click';
import { RegionHeading } from '../../ui/RegionHeading';

type Playlist = Extract<Source, { definitionId: 'media.playlist' }>;

type Line =
  | { id: string; part: 'playlist'; placeInPlaylist: number; entry: EntryId }
  | { id: string; part: 'queue'; placeInQueue: number; entry: EntryId }
  | { id: string; part: 'drop'; entry: undefined };

type Landing =
  | { kind: 'move'; from: number; to: number }
  | { kind: 'queue'; entry: EntryId; at: number }
  | { kind: 'requeue'; from: number; to: number };

function usePicture(media: MediaApi, item: Media): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (item.kind !== 'image') return undefined;
    let current = true;
    void media.resolveMedia([item]).then(([resolved]) => {
      if (current) setUrl(resolved?.url ?? undefined);
    });
    return () => {
      current = false;
    };
  }, [media, item]);
  return url;
}

const CARD_INSET = 28;

function EntryCard({ media, item }: { media: MediaApi; item: Media }) {
  const url = usePicture(media, item);
  const anchor = useRef<HTMLSpanElement>(null);
  const card = useRef<HTMLSpanElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number }>();
  const [loaded, setLoaded] = useState(false);
  useLayoutEffect(() => {
    const line = anchor.current?.parentElement;
    const drawn = card.current;
    if (!line || !drawn) return;
    const box = line.getBoundingClientRect();
    const size = { width: drawn.offsetWidth, height: drawn.offsetHeight };
    setPlace(
      tipPlace(
        {
          top: box.top,
          bottom: box.bottom,
          left: box.left + CARD_INSET,
          width: size.width,
        },
        size,
        { width: window.innerWidth, height: window.innerHeight },
      ),
    );
  }, [url, loaded]);
  return (
    <>
      <span ref={anchor} hidden />
      {createPortal(
        <span
          ref={card}
          className="entry-card"
          role="tooltip"
          style={place ?? { left: 0, top: 0, visibility: 'hidden' }}
        >
          {url !== undefined && (
            <img
              src={url}
              alt=""
              draggable={false}
              onLoad={() => {
                setLoaded(true);
              }}
            />
          )}
          <span>{item.name}</span>
        </span>,
        document.fullscreenElement ?? document.body,
      )}
    </>
  );
}

function EntryRow({
  label,
  number,
  name,
  seconds,
  grip,
  actions,
  open,
  missing,
}: {
  label: string;
  number: ReactNode;
  name: string;
  seconds:
    { value: number; onCommit: (seconds: number) => CommitResult } | undefined;
  grip:
    | {
        props: RowGrip;
        ref: (element: HTMLButtonElement | null) => void;
        onMoveKey: (event: KeyboardEvent) => void;
      }
    | undefined;
  actions: readonly GroupAction[];
  open?: { shown: boolean; toggle: () => void } | undefined;
  missing?: string | undefined;
}) {
  return (
    <div
      className="entry"
      role="group"
      aria-label={label}
      onKeyDown={rowDeleteKey}
      onClick={(event) => {
        const target = event.target as Element;
        if (target.closest('button, input, [role="slider"]')) return;
        open?.toggle();
      }}
    >
      {grip ? (
        <Grip
          ref={grip.ref}
          label={text('playlist.move', { entry: label })}
          tip={text('playlist.grip')}
          onKeyDown={grip.onMoveKey}
          {...grip.props}
        />
      ) : (
        <span className="grip-room" aria-hidden="true" />
      )}
      <span className="entry-number">{number}</span>
      {missing !== undefined && (
        <span
          className="missing-sign"
          role="img"
          aria-label={missing}
          data-tip={missing}
        >
          <MissingIcon />
        </span>
      )}
      {open ? (
        <button
          type="button"
          className="entry-name entry-open"
          aria-expanded={open.shown}
          onClick={open.toggle}
        >
          {name}
        </button>
      ) : (
        <span className="entry-name">{name}</span>
      )}
      {seconds && (
        <NumberField
          label={text('playlist.seconds')}
          unit={text('unit.seconds')}
          value={seconds.value}
          range={STILL_SECONDS_RANGE}
          onCommit={seconds.onCommit}
        />
      )}
      {actions.length > 0 && (
        <ButtonGroup
          label={text('playlist.actions', { entry: label })}
          items={actions}
        />
      )}
    </div>
  );
}

function stillSeconds(
  store: ProjectStore,
  source: Playlist,
  index: number,
  kind: Media['kind'] | undefined,
) {
  const { entries, changeEvery, advance } = source.parameters;
  const entry = entries[index];
  const perEntry = changeEvery === 'entry' && advance !== 'manual';
  if (!entry || !perEntry || kind !== 'image') return undefined;
  return {
    value: entry.seconds,
    onCommit: (seconds: number) =>
      store.commit(setPlaylistSeconds(source.id, index, seconds)),
  };
}

function useNextUp(
  runtime: MediaRuntime | undefined,
  source: Playlist,
): readonly EntryId[] {
  return useSyncExternalStore(
    (listener) =>
      runtime?.nextUp.queues.subscribe(listener) ?? (() => undefined),
    () => runtime?.nextUp.queues.getState()[source.id] ?? NOTHING,
  );
}

const NOTHING: readonly EntryId[] = [];

function playlistLanding(
  entries: readonly EntryId[],
  entry: EntryId,
  place: Line,
  below: boolean,
): Landing | null {
  if (place.part === 'drop') return { kind: 'queue', entry, at: 0 };
  if (place.part === 'queue')
    return { kind: 'queue', entry, at: place.placeInQueue + (below ? 1 : 0) };
  const to = movedTo(entries, entry, place.entry, below);
  return to === undefined
    ? null
    : { kind: 'move', from: entries.indexOf(entry), to };
}

function landing(
  entries: readonly EntryId[],
  queueIds: readonly string[],
  dragged: Line,
  place: Line,
  below: boolean,
): Landing | null | undefined {
  if (dragged.part === 'playlist')
    return playlistLanding(entries, dragged.entry, place, below);
  if (dragged.part !== 'queue' || place.part !== 'queue') return undefined;
  const to = movedTo(queueIds, dragged.id, place.id, below);
  return to === undefined
    ? null
    : { kind: 'requeue', from: dragged.placeInQueue, to };
}

function runLanding(
  store: ProjectStore,
  source: Playlist,
  runtime: MediaRuntime | undefined,
  drop: Landing,
): boolean {
  if (drop.kind === 'move') {
    return store.commit(movePlaylistEntry(source.id, drop.from, drop.to)).ok;
  }
  if (!runtime) return false;
  if (drop.kind === 'queue') runtime.nextUp.add(source.id, drop.entry, drop.at);
  else runtime.nextUp.move(source.id, drop.from, drop.to);
  return true;
}

function keyLanding(
  event: KeyboardEvent,
  line: Line,
  count: number,
): Landing | undefined {
  if (line.part === 'drop') return undefined;
  const from = line.part === 'queue' ? line.placeInQueue : line.placeInPlaylist;
  const to = keyPlace(event, 'inspector.move', from, count - 1);
  if (to === undefined || to < 0 || to >= count) return undefined;
  return line.part === 'queue'
    ? { kind: 'requeue', from, to }
    : { kind: 'move', from, to };
}

function useGripFocus() {
  const grips = useRef(new Map<string, HTMLButtonElement | null>());
  const moved = useRef<string>(undefined);
  useEffect(() => {
    if (moved.current === undefined) return;
    grips.current.get(moved.current)?.focus();
    moved.current = undefined;
  });
  return {
    keep: (id: string, element: HTMLButtonElement | null) => {
      grips.current.set(id, element);
    },
    focusNext: (id: string) => {
      moved.current = id;
    },
  };
}

function useLineMoves(
  store: ProjectStore,
  source: Playlist,
  runtime: MediaRuntime | undefined,
  queue: readonly EntryId[],
) {
  const entries = source.parameters.entries.map((entry) => entry.id);
  const queueIds = queue.map((_, index) => `queue:${String(index)}`);
  const grips = useGripFocus();
  const drag = useRowDrag<Line, Landing>(
    (dragged, place, below) =>
      landing(entries, queueIds, dragged, place, below),
    (drop) => {
      runLanding(store, source, runtime, drop);
    },
  );
  return {
    drag,
    grip: (line: Line) => ({
      props: drag.grip(line),
      ref: (element: HTMLButtonElement | null) => {
        grips.keep(line.id, element);
      },
      onMoveKey: (event: KeyboardEvent) => {
        const count = line.part === 'queue' ? queue.length : entries.length;
        const drop = keyLanding(event, line, count);
        if (!drop) return;
        event.preventDefault();
        if (!runLanding(store, source, runtime, drop)) return;
        grips.focusNext(
          drop.kind === 'requeue' ? `queue:${String(drop.to)}` : line.id,
        );
      },
    }),
  };
}

function PartHead({
  words,
  children,
}: {
  words: string;
  children?: ReactNode;
}) {
  return (
    <div className="entries-part">
      <RegionHeading level={4}>{words}</RegionHeading>
      {children}
    </div>
  );
}

interface Lines {
  source: Playlist;
  store: ProjectStore;
  media: MediaApi;
  runtime: MediaRuntime | undefined;
  items: ReadonlyMap<Media['id'], Media>;
  places: ReadonlyMap<EntryId, number>;
  moves: ReturnType<typeof useLineMoves>;
  pointed: string | undefined;
  setPointed: (id: string | undefined) => void;
  opened: string | undefined;
  setOpened: (id: string | undefined) => void;
  missing: ReadonlySet<Media['id']>;
}

function LineNumber({ line, number }: { line: Line; number: string }) {
  if (line.id === 'now') {
    return (
      <span
        role="img"
        aria-label={text('playlist.playing')}
        data-tip={text('playlist.playing')}
      >
        <PlayIcon />
      </span>
    );
  }
  return line.part === 'queue' ? '' : number;
}

function shownEntry(list: Lines, line: Line) {
  const index = list.places.get(line.entry ?? ('' as EntryId)) ?? -1;
  const entry = list.source.parameters.entries[index];
  const item = entry && list.items.get(entry.media);
  return { index, item, name: item?.name ?? '' };
}

function lineLabel(line: Line, number: string, name: string): string {
  return line.part === 'queue'
    ? text('playlist.queued', { name })
    : text('playlist.entry', { number, name });
}

function locateAction(label: string, start: () => void): GroupAction {
  return {
    label: text('missing.locateEntry', { entry: label }),
    icon: <MissingIcon />,
    onRun: start,
  };
}

function lineClass(
  line: Line,
  place: string | undefined,
  looks: { skipped: boolean; shown: boolean; gone: boolean },
): string {
  return [
    place,
    line.id === 'now' ? 'on-screen' : '',
    looks.skipped ? 'skipped' : '',
    looks.shown ? 'opened' : '',
    looks.gone ? 'gone' : '',
  ]
    .filter(Boolean)
    .join(' ');
}

function openToggle(list: Lines, line: Line, shown: boolean) {
  return {
    shown,
    toggle: () => {
      list.setOpened(shown ? undefined : line.id);
    },
  };
}

function EntryLine({
  list,
  line,
  actions,
  grip = true,
}: {
  list: Lines;
  line: Line;
  actions: readonly GroupAction[];
  grip?: boolean;
}) {
  const { source, store, moves } = list;
  const state = lineState(list, line);
  const { index, item, name, gone, opens, shown } = state;
  const locate = useLocate(item, list.media, store);
  const number = String(index + 1);
  const label = lineLabel(line, number, name);
  const all = gone ? [locateAction(label, locate.start), ...actions] : actions;
  const place: { className?: string | undefined } =
    line.id === 'now' ? {} : moves.drag.target(line);
  const className = lineClass(line, place.className, state);
  const queued = line.part === 'queue';
  return (
    <li
      {...place}
      {...(className ? { className } : {})}
      {...pointing(list, line)}
    >
      <EntryRow
        label={label}
        number={<LineNumber line={line} number={number} />}
        name={name}
        seconds={
          queued ? undefined : stillSeconds(store, source, index, item?.kind)
        }
        grip={grip ? moves.grip(line) : undefined}
        actions={all}
        missing={gone ? text('missing.sign', { name }) : undefined}
        open={opens ? openToggle(list, line, shown) : undefined}
      />
      <LineExtras list={list} line={line} state={state} block={locate.block} />
    </li>
  );
}

function pointing(list: Lines, line: Line) {
  const point = (on: boolean) => () => {
    list.setPointed(on ? line.id : undefined);
  };
  return {
    onMouseEnter: point(true),
    onMouseLeave: point(false),
    onFocus: point(true),
    onBlur: point(false),
  };
}

function lineState(list: Lines, line: Line) {
  const shownOne = shownEntry(list, line);
  const { index, item } = shownOne;
  const opens = line.part !== 'queue' && item?.kind === 'video';
  return {
    ...shownOne,
    gone: item !== undefined && list.missing.has(item.id),
    skipped: list.source.parameters.entries[index]?.skip === true,
    opens,
    shown: opens && list.opened === line.id,
  };
}

function LineExtras({
  list,
  line,
  state,
  block,
}: {
  list: Lines;
  line: Line;
  state: ReturnType<typeof lineState>;
  block: ReactNode;
}) {
  const { index, item, gone, shown } = state;
  return (
    <>
      {gone && block}
      {shown && item && (
        <EntryValues
          source={list.source}
          index={index}
          item={item}
          store={list.store}
          media={list.media}
        />
      )}
      {list.pointed === line.id && item && (
        <EntryCard key={item.id} media={list.media} item={item} />
      )}
    </>
  );
}

function removeAction(list: Lines, index: number): GroupAction {
  const { source, store } = list;
  const { entries } = source.parameters;
  return {
    label: text('playlist.remove'),
    icon: <DeleteIcon />,
    danger: true,
    unavailable:
      entries.length < 2
        ? text('playlist.lastStays')
        : lastPlayed(entries, index)
          ? text('playlist.lastPlayed')
          : undefined,
    onRun: () => {
      store.commit(removePlaylistEntry(source.id, index));
    },
  };
}

function skipAction(list: Lines, index: number): GroupAction {
  const { source, store } = list;
  const { entries } = source.parameters;
  const skip = entries[index]?.skip === true;
  return {
    label: text('playlist.skip'),
    icon: <SkipIcon />,
    pressed: skip,
    unavailable:
      !skip && lastPlayed(entries, index)
        ? text('playlist.lastPlayed')
        : undefined,
    onRun: () => {
      store.commit(setEntrySkip(source.id, index, !skip));
    },
  };
}

function PlaylistLine({ list, entry }: { list: Lines; entry: EntryId }) {
  const { source, runtime, places } = list;
  const index = places.get(entry) ?? -1;
  const skipped = source.parameters.entries[index]?.skip === true;
  const actions: GroupAction[] = [
    {
      label: text('playlist.addNext'),
      icon: <AddNextIcon />,
      unavailable: skipped ? text('playlist.skipped') : undefined,
      onRun: () => {
        runtime?.nextUp.add(source.id, entry);
      },
    },
    skipAction(list, index),
    removeAction(list, index),
  ];
  return (
    <EntryLine
      list={list}
      line={{
        id: `playlist:${entry}`,
        part: 'playlist',
        placeInPlaylist: index,
        entry,
      }}
      actions={actions}
    />
  );
}

function PlaylistLines({
  list,
  entries,
  played = false,
}: {
  list: Lines;
  entries: readonly EntryId[];
  played?: boolean;
}) {
  return (
    <ol
      {...(played
        ? {
            className: 'playlist-entries rows-tight played',
            'aria-label': text('playlist.played'),
            'data-tip': text('playlist.played'),
          }
        : { className: 'playlist-entries rows-tight' })}
    >
      {entries
        .filter((id) => list.places.has(id))
        .map((entry) => (
          <PlaylistLine key={`playlist:${entry}`} list={list} entry={entry} />
        ))}
    </ol>
  );
}

function NextUpDrop({ list }: { list: Lines }) {
  const drop = list.moves.drag.target(
    { id: 'drop', part: 'drop', entry: undefined },
    'before',
  );
  return (
    <>
      <PartHead words={text('playlist.nextUp')} />
      <div
        {...drop}
        className={['entries-drop', drop.className].filter(Boolean).join(' ')}
      >
        {text('playlist.dropNext')}
      </div>
    </>
  );
}

function NextUp({ list, queue }: { list: Lines; queue: readonly EntryId[] }) {
  const { source, runtime, moves } = list;
  if (queue.length === 0) {
    return (
      moves.drag.dragged?.part === 'playlist' && <NextUpDrop list={list} />
    );
  }
  return (
    <>
      <PartHead words={text('playlist.nextUp')}>
        <span className="entry-count">{queue.length}</span>
      </PartHead>
      <ol className="playlist-entries rows-tight">
        {queue.map((entry, index) => (
          <EntryLine
            key={`queue:${String(index)}`}
            list={list}
            line={{
              id: `queue:${String(index)}`,
              part: 'queue',
              placeInQueue: index,
              entry,
            }}
            actions={[
              {
                label: text('playlist.unqueue'),
                icon: <UnqueueIcon />,
                onRun: () => {
                  runtime?.nextUp.remove(source.id, index);
                },
              },
            ]}
          />
        ))}
      </ol>
    </>
  );
}

function skippedOf(list: Lines): Set<EntryId> {
  return new Set(
    list.source.parameters.entries
      .filter((entry) => entry.skip)
      .map((entry) => entry.id),
  );
}

function PlayingParts({
  list,
  queue,
  playing,
  playback,
  panel,
}: {
  list: Lines;
  queue: readonly EntryId[];
  playing: PlaylistNow;
  playback: ReactNode;
  panel: ReactNode;
}) {
  const played = playing.played.filter((id) => list.places.has(id));
  return (
    <>
      <PartHead words={text('playlist.nowPlaying')}>{playback}</PartHead>
      {panel}
      <ol className="playlist-entries rows-tight">
        <EntryLine
          list={list}
          line={{
            id: 'now',
            part: 'playlist',
            placeInPlaylist: playing.index,
            entry: playing.id,
          }}
          actions={[
            skipAction(list, list.places.get(playing.id) ?? -1),
            removeAction(list, list.places.get(playing.id) ?? -1),
          ]}
          grip={false}
        />
      </ol>
      <NextUp list={list} queue={queue} />
      <PartHead words={text('playlist.then')}>
        {list.source.parameters.advance === 'shuffled' && (
          <span
            className="part-sign"
            role="img"
            aria-label={text('advance.shuffled')}
            data-tip={text('advance.shuffled')}
          >
            <ShuffleIcon />
          </span>
        )}
      </PartHead>
      <PlaylistLines
        list={list}
        entries={withSkipped(
          playing.then,
          list.source.parameters.entries.map((entry) => entry.id),
          skippedOf(list),
        )}
      />
      {played.length > 0 && (
        <PlaylistLines list={list} entries={played} played />
      )}
    </>
  );
}

export function PlaylistEntries({
  source,
  project,
  store,
  media,
  runtime,
  now,
  playback,
  panel,
}: {
  source: Playlist;
  project: Project;
  store: ProjectStore;
  media: MediaApi;
  runtime: MediaRuntime | undefined;
  now: PlaylistNow | undefined;
  playback: ReactNode;
  panel?: ReactNode;
}) {
  const { entries } = source.parameters;
  const places = new Map(entries.map((entry, index) => [entry.id, index]));
  const queue = useNextUp(runtime, source);
  const moves = useLineMoves(store, source, runtime, queue);
  const [open, toggle] = useFold(`${source.definitionId}.entries`);
  const [pointed, setPointed] = useState<string>();
  const [opened, setOpened] = useState<string>();
  const missing = new Set(useMissing(project, runtime).map((item) => item.id));
  const playing = now && places.has(now.id) ? now : undefined;
  const list: Lines = {
    source,
    store,
    media,
    runtime,
    items: new Map(project.media.map((item) => [item.id, item])),
    places,
    moves,
    pointed,
    setPointed,
    opened,
    setOpened,
    missing,
  };

  return (
    <>
      <Collapsible
        title={text('playlist.entries')}
        className="playlist-entries-box"
        open={open}
        onToggle={toggle}
        aside={
          (!open || !playing) && (
            <>
              <span
                className="entry-count"
                data-tip={text('playlist.count', {
                  count: String(entries.length),
                })}
              >
                {entries.length}
              </span>
              {playback}
            </>
          )
        }
      >
        <div
          className="entries-parts"
          onDragStart={() => {
            setPointed(undefined);
          }}
        >
          {playing ? (
            <PlayingParts
              list={list}
              queue={queue}
              playing={playing}
              playback={playback}
              panel={panel}
            />
          ) : (
            <>
              {panel}
              <NextUp list={list} queue={queue} />
              <PlaylistLines
                list={list}
                entries={entries.map((entry) => entry.id)}
              />
            </>
          )}
        </div>
      </Collapsible>
      {!open && panel}
    </>
  );
}

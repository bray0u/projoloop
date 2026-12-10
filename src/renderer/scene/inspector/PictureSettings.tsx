import { ButtonGroup, type GroupAction } from '../../ui/ButtonGroup';
import {
  NextIcon,
  PauseIcon,
  PlayIcon,
  PreviousIcon,
  RestartIcon,
  SlidersIcon,
} from '../../ui/icons';
import { useEffect, useState, type ReactNode } from 'react';
import type { MediaApi, MediaOwnership } from '../../../domain/bridge';
import {
  CHANGE_COUNT_RANGE,
  FPS_RANGE,
  END_BEHAVIORS,
  PLAYLIST_ADVANCES,
  PLAYLIST_CHANGES,
  PLAYLIST_FINALS,
  PLAYLIST_TRANSITIONS,
  SPEED_RANGE,
  TRANSITION_BEATS_RANGE,
  wayOf,
  type Media,
  type PlaylistParameters,
} from '../../../domain/definitions/media';
import {
  addPlaylistEntries,
  replaceMedia,
  setCameraMirror,
  setEndBehavior,
  setRestartWhenShown,
  setSequenceFps,
  setVideoTiming,
  type VideoTiming,
  setPlaylistSetting,
  type PlaylistSetting,
} from '../../../domain/edits';
import {
  isLink,
  type Project,
  type Source,
  type SourceId,
} from '../../../domain/project';
import type { ProjectStore } from '../../../domain/project-store';
import { text } from '../../../domain/strings';
import { CheckField, SelectField } from '../../ui/SelectField';
import { Collapsible } from '../../ui/Collapsible';
import { useFold } from '../../ui/folds';
import type { MediaRuntime } from '../../media/media-runtime';
import type { PlayerCommand, PlayerStatus } from '../../media/players';
import { DirectAdd } from './DirectAdd';
import { ADD_WAYS } from './MediaReview';
import {
  PlaybackBindButton,
  PlaybackBindPanel,
  usePlaybackBind,
} from './PlaybackBind';
import { ChoiceButtons } from '../../ui/ChoiceButtons';
import { PlaylistEntries } from './PlaylistEntries';
import { NumberRow } from '../../ui/SettingRow';
import { ReactiveField } from './Reactions';
import { LocateButton, useLocate } from './Locate';
import { UNIT_RANGE } from '../../../domain/values';
import { Hint } from '../../ui/Hint';
import {
  captureAction,
  captureWords,
  StatusLine,
  useStatus,
} from './MediaStatus';
import { ScreenSettings } from './ScreenSettings';
import { CameraSelect, useCameras } from './CameraSelect';

const QUARTER_BEAT = 0.25;

type Of<Kind extends Source['definitionId']> = Extract<
  Source,
  { definitionId: Kind }
>;

function FileStatus({
  status,
  item,
  media,
  store,
}: {
  status: PlayerStatus | undefined;
  item: Media | undefined;
  media: MediaApi;
  store: ProjectStore;
}) {
  const locate = useLocate(item, media, store);
  const missing = status?.detail === 'missing' && item !== undefined;
  return (
    <>
      <div className="status-row">
        <StatusLine status={status} />
        {missing && <LocateButton item={item} onLocate={locate.start} />}
      </div>
      {missing && locate.block}
    </>
  );
}

type Playback = [PlayerCommand, Parameters<typeof text>[0], ReactNode];

const PLAY: Playback = ['play', 'media.play', <PlayIcon key="play" />];
const PAUSE: Playback = ['pause', 'media.pause', <PauseIcon key="pause" />];
const RESTART: Playback = [
  'restart',
  'media.restart',
  <RestartIcon key="restart" />,
];
const PREVIOUS: Playback = [
  'previous',
  'playlist.previous',
  <PreviousIcon key="previous" />,
];
const NEXT: Playback = ['next', 'playlist.next', <NextIcon key="next" />];

export function playbackButtons(
  status: PlayerStatus | undefined,
  playlist: boolean,
): Playback[] {
  const toggle = status?.transport === 'playing' ? PAUSE : PLAY;
  return playlist ? [PREVIOUS, toggle, NEXT, RESTART] : [toggle, RESTART];
}

function Transport({
  status,
  playlist = false,
  sourceId,
  runtime,
}: {
  status: PlayerStatus | undefined;
  playlist?: boolean;
  sourceId: SourceId;
  runtime: MediaRuntime | undefined;
}) {
  return (
    <ButtonGroup
      label={text('media.playback')}
      items={playbackButtons(status, playlist).map(
        ([command, label, icon]): GroupAction => ({
          label: text(label),
          icon,
          lit: command === 'pause',
          onRun: () => {
            runtime?.command(sourceId, command);
          },
        }),
      )}
    />
  );
}

function replacedWay(project: Project, id: Media['id']): MediaOwnership {
  const item = project.media.find((entry) => entry.id === id);
  return item ? wayOf(item) : 'link';
}

const FAMILY_OF = {
  'media.image': 'image',
  'media.video': 'video',
  'media.sequence': 'sequence',
} as const;

function UnreadableFrame({
  project,
  id,
  status,
}: {
  project: Project;
  id: Media['id'];
  status: PlayerStatus | undefined;
}) {
  const item = project.media.find((entry) => entry.id === id);
  const name =
    item?.kind === 'sequence' && status?.unreadableFrame !== undefined
      ? item.frames[status.unreadableFrame]
      : undefined;
  return name === undefined ? null : (
    <Hint className="note">{text('sequence.unreadable', { name })}</Hint>
  );
}

function FileLine({ project, id }: { project: Project; id: Media['id'] }) {
  const item = project.media.find((entry) => entry.id === id);
  if (!item) return null;
  return (
    <p className="sentence">
      {item.kind === 'sequence'
        ? `${text('review.folder', { name: item.name })} · ${text('sequence.frames', { count: String(item.frames.length) })}`
        : text('media.file', { name: item.name })}{' '}
      ·{' '}
      {text(
        item.location.type === 'linked' ? 'media.linked' : 'media.imported',
      )}
    </p>
  );
}

function VideoTimingRows({
  source,
  store,
  duration,
}: {
  source: Of<'media.video'>;
  store: ProjectStore;
  duration: number | undefined;
}) {
  const { speed, startFrom, endAt } = source.parameters;
  const commit = (key: VideoTiming) => (value: number, gesture?: object) =>
    store.commit(setVideoTiming(source.id, key, value), gesture);
  return (
    <>
      <ReactiveField
        setting="speed"
        label={text('media.speed')}
        value={speed}
        range={SPEED_RANGE}
        scale={100}
        onCommit={commit('speed')}
      />
      {duration !== undefined && (
        <>
          <ReactiveField
            setting="startFrom"
            label={text('media.startFrom.field')}
            value={startFrom}
            range={UNIT_RANGE}
            scale={duration}
            onCommit={commit('startFrom')}
          />
          <ReactiveField
            setting="endAt"
            label={text('media.endAt.field')}
            value={endAt}
            range={UNIT_RANGE}
            scale={duration}
            onCommit={commit('endAt')}
          />
        </>
      )}
    </>
  );
}

interface Props<Kind extends Source['definitionId']> {
  source: Of<Kind>;
  project: Project;
  store: ProjectStore;
  media: MediaApi;
  runtime: MediaRuntime | undefined;
}

function OneFileSettings({
  source,
  project,
  store,
  media,
  runtime,
}: Props<'media.image' | 'media.video' | 'media.sequence'>) {
  const status = useStatus(runtime, source.id);
  const sequence = source.definitionId === 'media.sequence';
  const timed =
    source.definitionId !== 'media.image' || status?.picture === 'animated';
  return (
    <>
      <FileLine project={project} id={source.parameters.media} />
      {sequence && (
        <UnreadableFrame
          project={project}
          id={source.parameters.media}
          status={status}
        />
      )}
      <FileStatus
        status={status}
        item={project.media.find((item) => item.id === source.parameters.media)}
        media={media}
        store={store}
      />
      {timed && (
        <PlaybackSettings
          source={source}
          project={project}
          store={store}
          runtime={runtime}
          status={status}
        />
      )}
      <DirectAdd
        label={sequence ? 'media.replace.folder' : 'media.replace'}
        family={FAMILY_OF[source.definitionId]}
        way={replacedWay(project, source.parameters.media)}
        media={media}
        onAdded={([first]) => {
          if (first) store.commit(replaceMedia(source.id, first));
        }}
      />
    </>
  );
}

function PlaybackSettings({
  source,
  project,
  store,
  runtime,
  status,
}: Omit<Props<'media.image' | 'media.video' | 'media.sequence'>, 'media'> & {
  status: PlayerStatus | undefined;
}) {
  const bind = usePlaybackBind();
  const video = source.definitionId !== 'media.image';
  return (
    <>
      <div className="playback-line">
        <Transport status={status} sourceId={source.id} runtime={runtime} />
        {video && (
          <PlaybackBindButton
            source={source}
            open={bind.open}
            onToggle={bind.toggle}
          />
        )}
      </div>
      {video && bind.open && (
        <PlaybackBindPanel source={source} project={project} />
      )}
      <SelectField
        label={text('media.end')}
        value={source.parameters.end}
        choices={END_BEHAVIORS}
        name={(end) => text(`end.${end}`)}
        onChange={(end) => {
          store.commit(setEndBehavior(source.id, end));
        }}
      />
      <KindRows source={source} store={store} status={status} />
    </>
  );
}

function KindRows({
  source,
  store,
  status,
}: Pick<
  Props<'media.image' | 'media.video' | 'media.sequence'>,
  'source' | 'store'
> & { status: PlayerStatus | undefined }) {
  return (
    <>
      {source.definitionId === 'media.sequence' && (
        <NumberRow
          label={text('sequence.fps')}
          unit={text('sequence.fps.unit')}
          value={source.parameters.fps}
          range={FPS_RANGE}
          whole
          onCommit={(fps, gesture) =>
            store.commit(setSequenceFps(source.id, fps), gesture)
          }
        />
      )}
      {source.definitionId !== 'media.image' && (
        <CheckField
          label={text('media.restartWhenShown')}
          checked={source.parameters.restartWhenShown}
          onChange={(checked) => {
            store.commit(setRestartWhenShown(source.id, checked));
          }}
        />
      )}
      {source.definitionId === 'media.video' && (
        <VideoTimingRows
          source={source}
          store={store}
          duration={status?.durationSeconds}
        />
      )}
    </>
  );
}

function PlaylistGroup({
  source,
  store,
}: Pick<Props<'media.playlist'>, 'source' | 'store'>) {
  const { advance, repeat, final, changeEvery, changeCount } =
    source.parameters;
  const { transition, transitionBeats } = source.parameters;
  const set = <Key extends PlaylistSetting>(
    key: Key,
    value: PlaylistParameters[Key],
    gesture?: object,
  ) => store.commit(setPlaylistSetting(source.id, key, value), gesture);
  const [open, toggle] = useFold(`${source.definitionId}.settings`);
  return (
    <Collapsible
      title={text('playlist.group')}
      className="playlist-settings"
      open={open}
      onToggle={toggle}
    >
      <SelectField
        label={text('playlist.advance')}
        value={advance}
        choices={PLAYLIST_ADVANCES}
        name={(choice) => text(`advance.${choice}`)}
        onChange={(choice) => set('advance', choice)}
      />
      {advance !== 'manual' && (
        <SelectField
          label={text('playlist.changeEvery')}
          value={changeEvery}
          choices={PLAYLIST_CHANGES}
          name={(choice) => text(`change.${choice}`)}
          onChange={(choice) => set('changeEvery', choice)}
        />
      )}
      {advance !== 'manual' && changeEvery !== 'entry' && (
        <NumberRow
          label={text('playlist.changeCount')}
          unit={text(`unit.${changeEvery}`)}
          value={changeCount}
          range={CHANGE_COUNT_RANGE}
          whole
          onCommit={(count, gesture) => set('changeCount', count, gesture)}
        />
      )}
      <SelectField
        label={text('playlist.transition')}
        value={transition}
        choices={PLAYLIST_TRANSITIONS}
        name={(choice) => text(`transition.${choice}`)}
        onChange={(choice) => set('transition', choice)}
      />
      {transition !== 'instant' && (
        <NumberRow
          label={text('playlist.transitionBeats')}
          value={transitionBeats}
          range={TRANSITION_BEATS_RANGE}
          step={QUARTER_BEAT}
          onCommit={(beats, gesture) => set('transitionBeats', beats, gesture)}
        />
      )}
      <CheckField
        label={text('playlist.repeat')}
        checked={repeat}
        onChange={(checked) => set('repeat', checked)}
      />
      <CheckField
        label={text('media.restartWhenShown')}
        checked={source.parameters.restartWhenShown}
        onChange={(checked) => {
          store.commit(setRestartWhenShown(source.id, checked));
        }}
      />
      {!repeat && (
        <SelectField
          label={text('playlist.final')}
          value={final}
          choices={PLAYLIST_FINALS}
          name={(choice) => text(`final.${choice}`)}
          onChange={(choice) => set('final', choice)}
        />
      )}
      <ReactiveField
        setting="speed"
        label={text('media.speed')}
        value={source.parameters.speed}
        range={SPEED_RANGE}
        scale={100}
        onCommit={(speed, gesture) => set('speed', speed, gesture)}
      />
    </Collapsible>
  );
}

function PlaylistSettings({
  source,
  project,
  store,
  media,
  runtime,
}: Props<'media.playlist'>) {
  const status = useStatus(runtime, source.id);
  const bind = usePlaybackBind();
  return (
    <>
      {status?.readiness !== 'ready' && <StatusLine status={status} />}
      <PlaylistGroup source={source} store={store} />
      <PlaylistEntries
        source={source}
        project={project}
        store={store}
        media={media}
        runtime={runtime}
        now={status?.entry}
        playback={
          <>
            <Transport
              status={status}
              playlist
              sourceId={source.id}
              runtime={runtime}
            />
            <PlaybackBindButton
              source={source}
              open={bind.open}
              onToggle={bind.toggle}
            />
          </>
        }
        panel={
          bind.open && <PlaybackBindPanel source={source} project={project} />
        }
      />
      <DirectAdd
        label="playlist.add"
        family="files"
        way={source.parameters.addAs}
        media={media}
        onAdded={(added) => {
          store.commit(addPlaylistEntries(source.id, added));
        }}
      >
        <ChoiceButtons
          label={text('playlist.addAs')}
          bare
          value={source.parameters.addAs}
          choices={ADD_WAYS}
          name={(way) => text(`way.${way}`)}
          fullName={(way) => text(`way.${way}.full`)}
          onChange={(way) => {
            store.commit(setPlaylistSetting(source.id, 'addAs', way));
          }}
        />
      </DirectAdd>
    </>
  );
}

function useCameraSettings(media: MediaApi): boolean {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    let live = true;
    void media.cameraSettings().then((answer) => {
      if (live) setAvailable(answer);
    });
    return () => {
      live = false;
    };
  }, [media]);
  return available;
}

function CameraSettings({
  source,
  store,
  runtime,
  media,
}: Props<'capture.camera'>) {
  const status = useStatus(runtime, source.id);
  const settings = useCameraSettings(media);
  const [paired, setPaired] = useState<string | undefined>();
  const cameras = useCameras(String(status?.transport) + '/' + String(paired));
  useEffect(() => {
    void runtime?.cameraPairing(source.id).then(setPaired);
  }, [runtime, source.id, status]);
  const capturing = status?.transport === 'capturing';
  return (
    <>
      <div className="status-row">
        <StatusLine status={status} />
        <ButtonGroup
          label={text('camera.device')}
          items={[
            captureAction(
              status,
              paired !== undefined,
              captureWords('camera'),
              (command) => {
                runtime?.command(source.id, command);
              },
            ),
            ...(settings
              ? [
                  {
                    label: text('camera.settings'),
                    icon: <SlidersIcon />,
                    onRun: () => {
                      void media.openCameraSettings();
                    },
                  },
                ]
              : []),
          ]}
        />
      </div>
      <CameraSelect
        cameras={cameras}
        paired={paired}
        disabled={capturing}
        onPick={(device) => {
          void runtime
            ?.pickCamera(source.id, device.deviceId, device.label)
            .then(() => {
              setPaired(device.deviceId);
            });
        }}
      />
      <CheckField
        label={text('camera.mirror')}
        checked={source.parameters.mirror}
        onChange={(checked) => {
          store.commit(setCameraMirror(source.id, checked));
        }}
      />
    </>
  );
}

export function PictureSettings(props: Props<Source['definitionId']>) {
  const { source } = props;
  switch (source.definitionId) {
    case 'media.image':
    case 'media.video':
    case 'media.sequence':
      return <OneFileSettings {...props} source={source} />;
    case 'media.playlist':
      return <PlaylistSettings {...props} source={source} />;
    case 'capture.camera':
      return <CameraSettings {...props} source={source} />;
    case 'capture.screen':
      return <ScreenSettings {...props} source={source} />;
    default:
      return null;
  }
}

export function isPicture(source: Source): boolean {
  return (
    source.definitionId.startsWith('media.') ||
    source.definitionId === 'capture.camera' ||
    source.definitionId === 'capture.screen' ||
    isLink(source)
  );
}

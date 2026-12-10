import { useEffect, useRef } from 'react';
import { actionExists } from '../../domain/bindings';
import { outputReview, verdict } from '../../domain/preflight';
import type { ProjectStore } from '../../domain/project-store';
import type { Size } from '../../domain/projection';
import type { RemoteMove, RemotePress } from '../../domain/remote';
import type { RemoteStore } from '../app/remote-store';
import type { ControlsRuntime } from '../controls/controls-runtime';
import { moveMouse } from '../controls/move-mouse';
import { everyMs, laterBy } from '../display-frames';
import { createRemoteMouse } from './remote-mouse';
import { remoteMice, remoteShow } from './remote-show';
import type { RunRuntime } from './run-runtime';
import { preflightNow, type ShowServices } from './services';
import { runActions } from './use-run';

const WORDED_EVERY_MS = 250;

export function remotePress(
  store: ProjectStore,
  run: RunRuntime,
  held: () => boolean,
  move: (move: RemoteMove) => void = () => undefined,
) {
  const act = runActions(run);
  return (press: RemotePress): void => {
    if (press.kind === 'mouse') move(press);
    else if (press.kind === 'release') {
      if (!held()) run.setBlackout(false);
    } else if (actionExists(store.getState().project, press)) act([press]);
  };
}

export interface RemoteRelayOptions {
  remote: RemoteStore;
  name: string;
  store: ProjectStore;
  run: RunRuntime;
  held: () => boolean;
  position: () => number;
  now?: () => number;
  every?: (tick: () => void, ms: number) => () => void;
  controls?: Pick<ControlsRuntime, 'engine' | 'refresh'> | undefined;
  displays?: () => Readonly<Record<string, Size>>;
  later?: (run: () => void, ms: number) => () => void;
  opened?: () => string | undefined;
}

const NO_DISPLAYS = {};
const NO_SERVICES: Partial<ShowServices> = {};

function placesOf({
  store,
  run,
  controls,
  displays,
  opened,
}: RemoteRelayOptions) {
  return () => ({
    project: store.getState().project,
    run: run.getState(),
    displays: displays ? displays() : NO_DISPLAYS,
    mouse: controls !== undefined,
    opened: opened?.(),
  });
}

function fingersOf(
  { store, controls, later = laterBy }: RemoteRelayOptions,
  places: ReturnType<typeof placesOf>,
) {
  return createRemoteMouse({
    move(source, at) {
      if (controls) moveMouse({ runtime: controls, store }, source, at);
    },
    listed: (source) => remoteMice(places()).some(({ id }) => id === source),
    later,
  });
}

export function createRemoteRelay(options: RemoteRelayOptions): () => void {
  const { remote, store, run, position } = options;
  const { link } = remote;
  if (!link) return () => undefined;
  const now = options.now ?? (() => performance.now());
  const every = options.every ?? ((tick, ms) => everyMs(ms, tick));
  const places = placesOf(options);
  const mouse = fingersOf(options, places);
  let sent: string | undefined;
  const tell = () => {
    mouse.keep();
    const show = remoteShow({
      ...places(),
      name: options.name,
      held: options.held(),
      auto: run.auto.state.getState(),
      playing: run.arrangements.state.getState().playing,
      played: run.arrangements.played(),
      at: { beat: position(), timeMs: now() },
      padRate: remote.padRate.getState(),
    });
    const words = JSON.stringify(show);
    if (words === sent) return;
    sent = words;
    link.showRemote(show);
  };
  let stopTelling: (() => void) | undefined;
  const follow = (on: boolean) => {
    if (on === (stopTelling !== undefined)) return;
    if (!on) {
      stopTelling?.();
      stopTelling = undefined;
      sent = undefined;
      mouse.stop();
      return;
    }
    const stops = [
      run.subscribe(tell),
      run.auto.state.subscribe(tell),
      run.arrangements.state.subscribe(tell),
      remote.padRate.subscribe(tell),
      every(tell, WORDED_EVERY_MS),
    ];
    stopTelling = () => {
      for (const stop of stops) stop();
    };
    tell();
  };
  const stopPresses = link.onRemotePress(
    remotePress(store, run, options.held, (move) => {
      mouse.hear(move);
    }),
  );
  const stopStatus = remote.subscribe((status) => {
    follow(status.on);
  });
  follow(remote.getState().on);
  return () => {
    stopPresses();
    stopStatus();
    follow(false);
    mouse.stop();
    link.showRemote(null);
  };
}

export function useRemote(
  remote: RemoteStore,
  name: string,
  services: ShowServices | undefined,
  opened: () => string | undefined = () => undefined,
): void {
  const latest = useRef(services);
  const open = useRef(opened);
  useEffect(() => {
    latest.current = services;
    open.current = opened;
  });
  const { store, run, clock, controls, projection } = services ?? NO_SERVICES;
  useEffect(() => {
    if (!store || !run || !clock) return undefined;
    return createRemoteRelay({
      controls,
      opened: () => open.current(),
      displays: () => projection?.getState().assignments ?? NO_DISPLAYS,
      remote,
      name,
      store,
      run,
      held: () =>
        latest.current === undefined ||
        verdict(outputReview(preflightNow(latest.current))) !== 'healthy',
      position: () => clock.position(performance.now()),
    });
  }, [remote, name, store, run, clock, controls, projection]);
}

import { ShellKeys } from '../help/KeysSheet';
import { useState } from 'react';
import { RestoreBackupDialog } from '../backups/RestoreBackupDialog';
import { Button } from '../ui/Button';
import { ThemePopup, useThemeAsked } from './ThemePopup';
import type { ColumnsStore } from './columns-store';
import { createRowOrderStore, type RowOrderStore } from './row-order-store';
import type { TooltipsStore } from './tooltips-store';
import { createOscStore, type OscStore } from './osc-store';
import { createRemoteStore, type RemoteStore } from './remote-store';
import type { RenderQualityStore } from './render-quality-store';
import { createFrameRateStore, type FrameRateStore } from './frame-rate-store';
import {
  createVideoDecodingStore,
  type VideoDecodingStore,
} from './video-decoding-store';
import type { ThemeStore } from './theme-store';
import { useStore } from 'zustand';
import { text } from '../../domain/strings';
import type { AppController, OpenProblem } from './app-controller';
import type { RenderClient } from '../render-client';
import type { Capturer } from '../audio/audio-runtime';
import type { Devices } from '../controls/controls-runtime';
import { SettingsDialog } from '../settings/SettingsDialog';
import { NewProjectForm } from './NewProjectForm';
import { StartScreen } from './StartScreen';
import type { StartStore } from './start-store';
import { useShell } from './shell';
import { ProjectScreen } from './ProjectScreen';
import { TooltipLayer } from '../ui/Tooltip';
import { createPerfServices, type PerfServices } from '../perf/perf-services';
import {
  createPresetsServices,
  PresetsProvider,
  type PresetsServices,
} from '../presets/presets-store';
import type { LinkReading } from '../../domain/link';

export interface AppProps {
  controller: AppController;
  client: RenderClient;
  capture: Capturer;
  devices: Devices;
  theme: ThemeStore;
  start: StartStore;
  columns: ColumnsStore;
  tooltips: TooltipsStore;
  quality: RenderQualityStore;
  frameRate?: FrameRateStore;
  videoDecoding?: VideoDecodingStore;
  rowOrder?: RowOrderStore;
  perf?: PerfServices;
  remote?: RemoteStore;
  osc?: OscStore;
  presets?: PresetsServices;
  onOpenSettings: (listener: () => void) => () => void;
  onOpenKeys: (listener: () => void) => () => void;
  readLink?: () => Promise<LinkReading | null>;
}

type Services = Pick<
  AppProps,
  | 'frameRate'
  | 'videoDecoding'
  | 'rowOrder'
  | 'perf'
  | 'presets'
  | 'remote'
  | 'osc'
>;

function useServices(given: Services): Required<Services> {
  const [own] = useState<Required<Services>>(() => ({
    frameRate: createFrameRateStore(),
    videoDecoding: createVideoDecodingStore(),
    rowOrder: createRowOrderStore(),
    perf: createPerfServices(),
    presets: createPresetsServices(),
    remote: createRemoteStore(),
    osc: createOscStore(),
  }));
  return {
    frameRate: given.frameRate ?? own.frameRate,
    videoDecoding: given.videoDecoding ?? own.videoDecoding,
    rowOrder: given.rowOrder ?? own.rowOrder,
    perf: given.perf ?? own.perf,
    presets: given.presets ?? own.presets,
    remote: given.remote ?? own.remote,
    osc: given.osc ?? own.osc,
  };
}

export function App({
  controller,
  client,
  capture,
  devices,
  theme,
  start,
  columns,
  tooltips,
  quality,
  onOpenSettings,
  onOpenKeys,
  readLink,
  ...given
}: AppProps) {
  const { frameRate, videoDecoding, rowOrder, perf, presets, remote, osc } =
    useServices(given);
  const project = useStore(controller, (state) => state.project);
  const problem = useStore(controller, (state) => state.problem);
  const newForm = useStore(controller, (state) => state.newForm);
  const restoring = useStore(controller, (state) => state.restoring);
  const asked = useThemeAsked(theme);
  const shell = useShell(
    {
      theme,
      start,
      columns,
      tooltips,
      quality,
      frameRate,
      videoDecoding,
      rowOrder,
      perf,
      remote,
      osc,
    },
    asked,
    { onOpenSettings, onOpenKeys },
  );
  const delay = useStore(tooltips);
  return (
    <PresetsProvider value={presets}>
      <TooltipLayer delay={delay} />
      {asked && <ThemePopup theme={theme} />}
      <div className="app" inert={asked}>
        {problem && (
          <ProblemBanner
            problem={problem}
            onDismiss={() => {
              controller.dismissProblem();
            }}
          />
        )}
        {newForm && (
          <NewProjectForm
            places={controller.places}
            onCreate={(place) => void controller.createProject(place)}
            onClose={() => {
              controller.closeNewForm();
            }}
          />
        )}
        {project && restoring && (
          <RestoreBackupDialog
            name={project.name}
            api={project.backups}
            store={project.store}
            autosave={project.autosave}
            onClose={() => {
              controller.closeRestore();
            }}
          />
        )}
        {project ? (
          <ProjectScreen
            project={project}
            client={client}
            capture={capture}
            devices={devices}
            shell={shell}
            readLink={readLink}
          />
        ) : (
          <>
            <StartScreen
              controller={controller}
              start={start}
              onSettings={() => {
                shell.openSettings('appearance');
              }}
            />
            <ShellKeys shell={shell} onAir={false} view={undefined} />
            {shell.modal === 'settings' && (
              <SettingsDialog
                section={shell.section}
                onSection={shell.setSection}
                onClose={() => {
                  shell.setModal(undefined);
                }}
                theme={theme}
                start={start}
                tooltips={tooltips}
                quality={quality}
                frameRate={frameRate}
                videoDecoding={videoDecoding}
                perfGraph={perf.graph}
                remote={remote}
                osc={osc}
              />
            )}
          </>
        )}
      </div>
    </PresetsProvider>
  );
}

function ProblemBanner({
  problem,
  onDismiss,
}: {
  problem: OpenProblem;
  onDismiss: () => void;
}) {
  return (
    <section className="app-problem" role="alert">
      <h2>{text('open.failed', { name: problem.name })}</h2>
      <ul>
        {problem.reasons.map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
      <Button onClick={onDismiss}>{text('open.dismiss')}</Button>
    </section>
  );
}

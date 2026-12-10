import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import type { ProjectStore } from '../../domain/project-store';
import { text } from '../../domain/strings';
import type { AudioRuntime } from '../audio/audio-runtime';
import type { GlobalClock } from '../audio/global-clock';
import type { ControlsScope } from '../bindings/controls-scope';
import type { StartStore } from '../app/start-store';
import type { ThemeStore } from '../app/theme-store';
import type { TooltipsStore } from '../app/tooltips-store';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { RegionHeading } from '../ui/RegionHeading';
import { BeatClockSection } from './BeatClockSection';
import type { RenderQualityStore } from '../app/render-quality-store';
import type { FrameRateStore } from '../app/frame-rate-store';
import type { VideoDecodingStore } from '../app/video-decoding-store';
import type { PerfGraphStore } from '../perf/perf-services';
import {
  AppearanceSection,
  RenderSection,
  StartupSection,
} from './ComputerSections';
import { ControllerLines, ControllersSection } from './ControllersSection';
import type { OscStore } from '../app/osc-store';
import type { RemoteStore } from '../app/remote-store';
import { RemoteSection } from './RemoteSection';
import {
  COMPUTER_SECTIONS,
  needsProject,
  PROJECT_SECTIONS,
  shownSection,
  type Section,
} from './sections';

export interface ProjectSettings {
  store: ProjectStore;
  audio: AudioRuntime;
  clock: GlobalClock;
  onAir: boolean;
  controls: ControlsScope;
}

interface ChosenLine {
  chosen: string | undefined;
  onChoose: (key: string) => void;
}

export interface SettingsDialogProps {
  section: Section;
  onSection: (section: Section) => void;
  onClose: () => void;
  theme: ThemeStore;
  start: StartStore;
  tooltips: TooltipsStore;
  quality: RenderQualityStore;
  frameRate?: FrameRateStore | undefined;
  videoDecoding?: VideoDecodingStore | undefined;
  perfGraph?: PerfGraphStore | undefined;
  remote: RemoteStore;
  osc: OscStore;
  project?: ProjectSettings | undefined;
}

function SectionGroup({
  title,
  sections,
  shown,
  onSection,
  under,
}: {
  title: string;
  sections: readonly Section[];
  shown: Section;
  onSection: (section: Section) => void;
  under?: ReactNode;
}) {
  return (
    <>
      <RegionHeading level={2}>{title}</RegionHeading>
      {sections.map((section) => (
        <Fragment key={section}>
          <Button
            tone="quiet"
            className="settings-tab"
            aria-pressed={section === shown}
            onClick={() => {
              onSection(section);
            }}
          >
            {text(`settings.section.${section}`)}
          </Button>
          {section === shown && under}
        </Fragment>
      ))}
    </>
  );
}

function SectionBody({
  shown,
  theme,
  start,
  tooltips,
  quality,
  frameRate,
  videoDecoding,
  perfGraph,
  remote,
  osc,
  project,
  line,
}: {
  shown: Section;
  theme: ThemeStore;
  start: StartStore;
  tooltips: TooltipsStore;
  quality: RenderQualityStore;
  frameRate: FrameRateStore | undefined;
  videoDecoding: VideoDecodingStore | undefined;
  perfGraph: PerfGraphStore | undefined;
  remote: RemoteStore;
  osc: OscStore;
  project: ProjectSettings | undefined;
  line: ChosenLine;
}) {
  if (shown === 'startup') return <StartupSection start={start} />;
  if (shown === 'render') {
    return (
      <RenderSection
        quality={quality}
        frameRate={frameRate}
        videoDecoding={videoDecoding}
        graph={perfGraph}
      />
    );
  }
  if (shown === 'remote') {
    return (
      <RemoteSection
        remote={remote}
        osc={osc}
        onAir={project?.onAir === true}
      />
    );
  }
  if (shown === 'appearance' || !project) {
    return <AppearanceSection theme={theme} tooltips={tooltips} />;
  }
  if (shown === 'controllers') {
    return (
      <ControllersSection
        scope={project.controls}
        osc={osc}
        onAir={project.onAir}
        {...line}
      />
    );
  }
  return (
    <BeatClockSection
      store={project.store}
      clock={project.clock}
      audio={project.audio}
      onAir={project.onAir}
      controls={project.controls.runtime}
    />
  );
}

export function SettingsDialog({
  section,
  onSection,
  onClose,
  theme,
  start,
  tooltips,
  quality,
  frameRate,
  videoDecoding,
  perfGraph,
  remote,
  osc,
  project,
}: SettingsDialogProps) {
  const shown = shownSection(section, project !== undefined);
  const [chosen, onChoose] = useState<string>();
  const line: ChosenLine = { chosen, onChoose };
  const layout = useRef<HTMLDivElement>(null);
  useEffect(() => {
    layout.current
      ?.querySelector<HTMLElement>('.settings-tab[aria-pressed="true"]')
      ?.focus();
  }, []);
  useEffect(() => {
    void start.refresh();
  }, [start]);
  return (
    <Dialog
      title={text('settings.title')}
      className="settings"
      onClose={onClose}
    >
      <div ref={layout} className="settings-layout">
        <nav
          className="settings-list rows-tight"
          aria-label={text('settings.sections')}
        >
          {project && (
            <SectionGroup
              title={text('settings.group.project')}
              sections={PROJECT_SECTIONS}
              shown={shown}
              onSection={onSection}
              under={
                shown === 'controllers' && (
                  <ControllerLines scope={project.controls} {...line} />
                )
              }
            />
          )}
          <SectionGroup
            title={text('settings.group.computer')}
            sections={COMPUTER_SECTIONS}
            shown={shown}
            onSection={onSection}
          />
        </nav>
        <div className="settings-shown">
          {project?.onAir && needsProject(shown) && shown !== 'controllers' && (
            <p className="settings-onair" role="note">
              {text('settings.onair')}
            </p>
          )}
          <SectionBody
            shown={shown}
            theme={theme}
            start={start}
            tooltips={tooltips}
            quality={quality}
            frameRate={frameRate}
            videoDecoding={videoDecoding}
            perfGraph={perfGraph}
            remote={remote}
            osc={osc}
            project={project}
            line={line}
          />
        </div>
      </div>
    </Dialog>
  );
}

import { useStore } from 'zustand';
import { STARTUP_CHOICES } from '../../domain/start';
import { text } from '../../domain/strings';
import {
  THEME_CHOICES,
  type Theme,
  type ThemeChoice,
} from '../../domain/theme';
import type { StartStore } from '../app/start-store';
import type { ThemeStore } from '../app/theme-store';
import type { TooltipsStore } from '../app/tooltips-store';
import {
  TOOLTIP_DELAY_MS_RANGE,
  tooltipDelaySchema,
} from '../../domain/tooltips';
import { KeptNumberRow } from './KeptNumberRow';
import { ChoiceButtons } from '../ui/ChoiceButtons';
import { ChoiceCards } from '../ui/ChoiceCards';
import { ThemeSample } from '../app/ThemePopup';
import type { RenderQualityStore } from '../app/render-quality-store';
import type { FrameRateStore } from '../app/frame-rate-store';
import { FRAME_RATES, frameRateSchema } from '../../domain/frame-rate';
import type { VideoDecodingStore } from '../app/video-decoding-store';
import { VIDEO_DECODINGS } from '../../domain/video-decoding';
import type { PerfGraphStore } from '../perf/perf-services';
import { CheckField } from '../ui/SelectField';
import {
  RENDER_QUALITIES,
  type RenderQuality,
} from '../../domain/render-quality';
import highPicture from './render-quality/high.jpg';
import balancedPicture from './render-quality/balanced.jpg';
import { Hint } from '../ui/Hint';
import {
  SHADERS_PER_SCENE_RANGE,
  shadersPerSceneSchema,
} from '../../domain/definitions/shader';
import { useShaderLimitStore } from '../app/shader-limit-store';
import { useOutputCloseStore } from '../app/output-close-store';

export function StartupSection({ start }: { start: StartStore }) {
  const startup = useStore(start, (view) => view.state?.startup);
  return (
    <div className="settings-section">
      <div className="settings-head">
        <h4>{text('settings.section.startup')}</h4>
        <p>{text('settings.computer')}</p>
      </div>
      <ChoiceButtons
        label={text('settings.startup.when')}
        value={startup}
        choices={STARTUP_CHOICES}
        name={(choice) => text(`settings.startup.${choice}`)}
        onChange={(choice) => {
          start.setStartup(choice);
        }}
      />
      <Hint>{text('settings.startup.note')}</Hint>
    </div>
  );
}

const QUALITY_PICTURES: Record<RenderQuality, string> = {
  high: highPicture,
  balanced: balancedPicture,
};

export function RenderSection({
  quality,
  frameRate,
  videoDecoding,
  graph,
}: {
  quality: RenderQualityStore;
  frameRate?: FrameRateStore | undefined;
  videoDecoding?: VideoDecodingStore | undefined;
  graph?: PerfGraphStore | undefined;
}) {
  const chosen = useStore(quality);
  return (
    <div className="settings-section">
      <div className="settings-head">
        <h4>{text('settings.section.render')}</h4>
        <p>{text('settings.computer')}</p>
      </div>
      <h5 id="settings-quality" className="settings-label">
        {text('settings.render.quality')}
      </h5>
      <ChoiceCards
        name="settings-quality"
        labelledBy="settings-quality"
        choices={RENDER_QUALITIES}
        chosen={chosen}
        onChoose={(step) => {
          quality.save(step);
        }}
        card={(step) => ({
          sampleClass: 'quality-sample',
          sample: <img alt="" src={QUALITY_PICTURES[step]} />,
          name: text(`settings.render.${step}`),
          about: text(`settings.render.${step}.about`),
        })}
      />
      {frameRate && <FrameRateRow frameRate={frameRate} />}
      {videoDecoding && <VideoDecodingRow videoDecoding={videoDecoding} />}
      <ShadersPerSceneRow />
      <OutputsClosableSwitch />
      {graph && <PerfGraphSwitch graph={graph} />}
    </div>
  );
}

function FrameRateRow({ frameRate }: { frameRate: FrameRateStore }) {
  const rate = useStore(frameRate);
  return (
    <>
      <ChoiceButtons
        label={text('settings.render.frameRate')}
        value={String(rate)}
        choices={FRAME_RATES.map(String)}
        name={(choice) => text('settings.render.fps', { rate: choice })}
        onChange={(choice) => {
          frameRate.save(frameRateSchema.parse(Number(choice)));
        }}
      />
      <Hint>{text('settings.render.frameRate.note')}</Hint>
    </>
  );
}

function VideoDecodingRow({
  videoDecoding,
}: {
  videoDecoding: VideoDecodingStore;
}) {
  const decoding = useStore(videoDecoding);
  return (
    <>
      <ChoiceButtons
        label={text('settings.render.videoDecoding')}
        value={decoding}
        choices={VIDEO_DECODINGS}
        name={(choice) => text(`settings.render.videoDecoding.${choice}`)}
        onChange={(choice) => {
          videoDecoding.save(choice);
        }}
      />
      <Hint>{text('settings.render.videoDecoding.note')}</Hint>
    </>
  );
}

function ShadersPerSceneRow() {
  return (
    <KeptNumberRow
      kept={useShaderLimitStore()}
      label={text('settings.render.shadersPerScene')}
      range={SHADERS_PER_SCENE_RANGE}
      schema={shadersPerSceneSchema}
      note={text('settings.render.shadersPerScene.note')}
    />
  );
}

function OutputsClosableSwitch() {
  const closable = useOutputCloseStore();
  const on = useStore(closable);
  return (
    <>
      <CheckField
        label={text('settings.render.outputsClosable')}
        checked={on}
        onChange={(checked) => {
          closable.save(checked);
        }}
      />
      <Hint>{text('settings.render.outputsClosable.note')}</Hint>
    </>
  );
}

function PerfGraphSwitch({ graph }: { graph: PerfGraphStore }) {
  const on = useStore(graph);
  return (
    <CheckField
      label={text('perf.graph.switch')}
      checked={on}
      onChange={(checked) => {
        graph.save(checked);
      }}
    />
  );
}

function aboutTheme(choice: ThemeChoice, system: Theme): string {
  return choice === 'system'
    ? text('theme.system.about', { theme: text(`theme.${system}`) })
    : text(`theme.${choice}.about`);
}

export function AppearanceSection({
  theme,
  tooltips,
}: {
  theme: ThemeStore;
  tooltips: TooltipsStore;
}) {
  const state = useStore(theme, (view) => view.state);
  if (!state) return null;
  return (
    <div className="settings-section">
      <div className="settings-head">
        <h4>{text('settings.section.appearance')}</h4>
        <p>{text('settings.computer')}</p>
      </div>
      <h5 id="settings-theme" className="settings-label">
        {text('settings.theme')}
      </h5>
      <ChoiceCards
        name="settings-theme"
        labelledBy="settings-theme"
        choices={THEME_CHOICES}
        chosen={state.choice ?? 'system'}
        onChoose={(choice) => {
          theme.choose(choice);
        }}
        card={(choice) => ({
          sampleClass: `theme-sample-${choice === 'system' ? state.system : choice}`,
          sample: <ThemeSample />,
          name: text(`theme.${choice}`),
          about: aboutTheme(choice, state.system),
        })}
      />
      <Hint>{text('settings.theme.note')}</Hint>
      <KeptNumberRow
        kept={tooltips}
        label={text('settings.tooltips.delay')}
        range={TOOLTIP_DELAY_MS_RANGE}
        schema={tooltipDelaySchema}
      />
    </div>
  );
}

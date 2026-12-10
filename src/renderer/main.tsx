import { createPerfServices } from './perf/perf-services';
import { createPresetsServices } from './presets/presets-store';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import analysisWorkletUrl from './audio/analysis-worklet.ts?worker&url';
import { webAudioCapturer } from './audio/web-audio';
import { webDevices } from './controls/web-devices';
import { createAppController } from './app/app-controller';
import { createColumnsStore } from './app/columns-store';
import { projectShaders } from './app/project-shaders';
import { createRowOrderStore } from './app/row-order-store';
import { createRenderClient } from './render-client';
import { ShaderGuardProvider } from './scene/shader-guard-room';
import {
  createShaderLimitStore,
  ShaderLimitProvider,
} from './app/shader-limit-store';
import { createShaderGuard } from './shader-guard';
import {
  createOutputCloseStore,
  OutputCloseProvider,
} from './app/output-close-store';
import {
  createStartStore,
  followRecentMenu,
  reopenAtStart,
} from './app/start-store';
import { createThemeStore } from './app/theme-store';
import { createTooltipsStore } from './app/tooltips-store';
import { createOscStore } from './app/osc-store';
import { createRemoteStore } from './app/remote-store';
import { createRenderQualityStore } from './app/render-quality-store';
import { createFrameRateStore } from './app/frame-rate-store';
import { createVideoDecodingStore } from './app/video-decoding-store';
import { followKept } from './app/kept-store';
import { clearSelectionOnPress } from './app/selection';
import './styles/index.css';

const root = document.getElementById('root');
if (!root) throw new Error('The page has no #root element.');

clearSelectionOnPress(window);

const worker = new Worker(
  new URL('../runtime/render-worker.ts', import.meta.url),
  { type: 'module' },
);
const client = createRenderClient(worker);
const shaderLimit = createShaderLimitStore(window.projoloop);
const outputClose = createOutputCloseStore(window.projoloop);
const controller = createAppController(window.projoloop, window, {
  shadersPerScene: () => shaderLimit.getState(),
});
const shaderGuard = createShaderGuard(
  client,
  window.projoloop,
  projectShaders(controller),
);

window.projoloop.onFileCommand((command) => {
  void controller.run(command);
});

const theme = createThemeStore(window.projoloop, document.documentElement);

const start = createStartStore(window.projoloop);

const columns = createColumnsStore(window.projoloop);

const tooltips = createTooltipsStore(window.projoloop);

const rowOrder = createRowOrderStore(window.projoloop);

const perf = createPerfServices(window.projoloop);

const presets = createPresetsServices(window.projoloop);

const quality = createRenderQualityStore(window.projoloop);
followKept(quality, (step) => {
  client.quality(step);
});

const frameRate = createFrameRateStore(window.projoloop);
followKept(frameRate, (rate) => {
  client.frameRate(rate);
});
const videoDecoding = createVideoDecodingStore(window.projoloop);
const readLink = () => window.projoloop.readLink();

const remote = createRemoteStore(window.projoloop);
const osc = createOscStore(window.projoloop);

const openRecent = (folder: string) => controller.openRecent(folder);
void reopenAtStart(start, openRecent);
followRecentMenu(window.projoloop, start, openRecent);

createRoot(root).render(
  <StrictMode>
    <ShaderGuardProvider value={shaderGuard}>
      <ShaderLimitProvider value={shaderLimit}>
        <OutputCloseProvider value={outputClose}>
          <App
            controller={controller}
            client={client}
            capture={webAudioCapturer(analysisWorkletUrl)}
            devices={webDevices}
            theme={theme}
            start={start}
            columns={columns}
            tooltips={tooltips}
            quality={quality}
            frameRate={frameRate}
            videoDecoding={videoDecoding}
            perf={perf}
            presets={presets}
            rowOrder={rowOrder}
            remote={remote}
            osc={osc}
            onOpenSettings={(listener) =>
              window.projoloop.onOpenSettings(listener)
            }
            onOpenKeys={(listener) => window.projoloop.onOpenKeys(listener)}
            readLink={readLink}
          />
        </OutputCloseProvider>
      </ShaderLimitProvider>
    </ShaderGuardProvider>
  </StrictMode>,
);

import { createOscStore } from '../app/osc-store';
import { createRemoteStore } from '../app/remote-store';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createNewProject } from '../../domain/new-project';
import { createProjectStore } from '../../domain/project-store';
import type { StartState } from '../../domain/start';
import { sequentialIds } from '../../domain/test-ids';
import type { ThemeState } from '../../domain/theme';
import { createAudioRuntime } from '../audio/audio-runtime';
import { createGlobalClock } from '../audio/global-clock';
import { createControlsRuntime } from '../controls/controls-runtime';
import { fakeDevices } from '../controls/test-devices';
import { createStartStore } from '../app/start-store';
import {
  fakeCapturer,
  fakeStartApi,
  fakeThemeApi,
  quietPairingApi,
} from '../test-kit';
import { createThemeStore } from '../app/theme-store';
import { createTooltipsStore } from '../app/tooltips-store';
import { createRenderQualityStore } from '../app/render-quality-store';
import { createFrameRateStore } from '../app/frame-rate-store';
import { createVideoDecodingStore } from '../app/video-decoding-store';
import { createPerfGraphStore } from '../perf/perf-services';
import {
  createShaderLimitStore,
  ShaderLimitProvider,
} from '../app/shader-limit-store';
import {
  createOutputCloseStore,
  OutputCloseProvider,
} from '../app/output-close-store';
import { SettingsDialog } from './SettingsDialog';
import {
  COMPUTER_SECTIONS,
  FIRST_SECTION,
  needsProject,
  PROJECT_SECTIONS,
  shownSection,
  type Section,
} from './sections';

const root = document.documentElement;
afterEach(() => {
  delete root.dataset['theme'];
});

const settle = () =>
  act(async () => {
    for (let step = 0; step < 10; step++) await Promise.resolve();
  });

async function setup(
  options: {
    section?: Section;
    project?: boolean;
    onAir?: boolean;
    theme?: ThemeState;
    start?: Partial<StartState>;
  } = {},
) {
  const themeApi = fakeThemeApi(options.theme);
  const startApi = fakeStartApi(options.start);
  const theme = createThemeStore(themeApi.api, root);
  const start = createStartStore(startApi.api);
  const tooltips = createTooltipsStore();
  const quality = createRenderQualityStore();
  const frameRate = createFrameRateStore();
  const videoDecoding = createVideoDecodingStore();
  const perfGraph = createPerfGraphStore();
  const store = createProjectStore(createNewProject(sequentialIds()));
  const project =
    (options.project ?? true)
      ? {
          store,
          audio: createAudioRuntime({
            store,
            api: quietPairingApi(),
            capture: fakeCapturer().capture,
          }),
          clock: createGlobalClock({ store }),
          onAir: options.onAir ?? false,
          controls: {
            runtime: createControlsRuntime({
              store,
              api: quietPairingApi(),
              devices: fakeDevices({ midi: 'grant' }).devices,
              client: { live: () => undefined },
            }),
            store,
            newId: sequentialIds(300),
            shownBinding: undefined,
            showBinding: () => undefined,
          },
        }
      : undefined;
  const onClose = vi.fn();
  function Held() {
    const [section, setSection] = useState<Section>(options.section ?? 'beat');
    return (
      <SettingsDialog
        section={section}
        onSection={setSection}
        onClose={onClose}
        theme={theme}
        start={start}
        tooltips={tooltips}
        quality={quality}
        frameRate={frameRate}
        videoDecoding={videoDecoding}
        perfGraph={perfGraph}
        remote={createRemoteStore()}
        osc={createOscStore()}
        project={project}
      />
    );
  }
  const shaderLimit = createShaderLimitStore();
  const outputClose = createOutputCloseStore();
  render(
    <ShaderLimitProvider value={shaderLimit}>
      <OutputCloseProvider value={outputClose}>
        <Held />
      </OutputCloseProvider>
    </ShaderLimitProvider>,
  );
  await settle();
  const dialog = screen.getByRole('dialog', { name: 'Settings' });
  const nav = within(
    screen.getByRole('navigation', { name: 'Settings sections' }),
  );
  const tab = (name: string) => nav.getByRole('button', { name });
  const heading = () => screen.getByRole('heading', { level: 4 });
  return {
    dialog,
    nav,
    tab,
    heading,
    onClose,
    project,
    themeApi,
    startApi,
    tooltips,
    quality,
    frameRate,
    videoDecoding,
    perfGraph,
    shaderLimit,
    outputClose,
  };
}

describe('the Settings window', () => {
  it('lists the project sections, Controllers first, then this computer’s', async () => {
    const { nav, tab, heading, dialog } = await setup();
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(
      nav.getAllByRole('button').map((button) => button.textContent),
    ).toEqual([
      'Controllers',
      'Beat clock',
      'Startup',
      'Appearance',
      'Render',
      'Remote',
    ]);
    expect(nav.getByText('This project')).toBeVisible();
    expect(nav.getByText('This computer')).toBeVisible();
    expect(tab('Beat clock')).toHaveAttribute('aria-pressed', 'true');
    expect(tab('Controllers')).toHaveAttribute('aria-pressed', 'false');
    expect(tab('Beat clock')).toHaveFocus();
    expect(heading()).toHaveTextContent('Beat clock');
  });

  it('shows the section chosen from the list', async () => {
    const { tab, heading } = await setup();
    fireEvent.click(tab('Controllers'));
    expect(heading()).toHaveTextContent('Controllers');
    expect(tab('Controllers')).toHaveAttribute('aria-pressed', 'true');
    expect(tab('Beat clock')).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(tab('Startup'));
    expect(heading()).toHaveTextContent('Startup');
    fireEvent.click(tab('Appearance'));
    expect(heading()).toHaveTextContent('Appearance');
    fireEvent.click(tab('Beat clock'));
    expect(heading()).toHaveTextContent('Beat clock');
  });

  it('opens on the section asked for, with the keys on its tab', async () => {
    const { tab, heading } = await setup({ section: 'startup' });
    expect(heading()).toHaveTextContent('Startup');
    expect(tab('Startup')).toHaveFocus();
  });

  it('without a project, lists this computer’s sections only and shows Appearance', async () => {
    const { nav, heading } = await setup({ project: false, section: 'beat' });
    expect(
      nav.getAllByRole('button').map((button) => button.textContent),
    ).toEqual(['Startup', 'Appearance', 'Render', 'Remote']);
    expect(nav.queryByText('This project')).toBeNull();
    expect(heading()).toHaveTextContent('Appearance');
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('Controllers lists its lines under its tab, only while it is shown', async () => {
    const { tab, nav, heading } = await setup();
    const lines = () => nav.queryByRole('list', { name: 'Controllers' });
    expect(lines()).toBeNull();
    fireEvent.click(tab('Controllers'));
    expect(heading()).toHaveTextContent('Controllers');
    expect(
      within(lines()!)
        .getAllByRole('button')
        .map((line) => line.textContent),
    ).toEqual(['All bindings0', 'Computer keyboard0●', 'OSC0○']);
    expect(lines()!.previousElementSibling).toBe(tab('Controllers'));
    fireEvent.click(tab('Beat clock'));
    expect(lines()).toBeNull();
  });

  it('keeps the chosen controller line while Settings stays open', async () => {
    const { tab, nav } = await setup({ section: 'controllers' });
    const keyboard = () =>
      nav.getByRole('button', { name: /^Computer keyboard/ });
    fireEvent.click(keyboard());
    fireEvent.click(tab('Beat clock'));
    fireEvent.click(tab('Controllers'));
    expect(keyboard()).toHaveAttribute('aria-pressed', 'true');
  });

  it('Off Air, controls drive nothing only while Controllers is shown', async () => {
    const { tab, project } = await setup();
    const listening = () =>
      project?.controls.runtime.state.getState().listenOnly;
    expect(listening()).toBe(false);
    fireEvent.click(tab('Controllers'));
    expect(listening()).toBe(true);
    fireEvent.click(tab('Beat clock'));
    expect(listening()).toBe(false);
  });

  it('On Air, Controllers says its own note and controls keep driving', async () => {
    const { dialog, project } = await setup({
      onAir: true,
      section: 'controllers',
    });
    expect(screen.queryByRole('note')).toBeNull();
    expect(
      within(dialog).getByText(/On Air: controls keep driving the show/),
    ).toBeVisible();
    expect(project?.controls.runtime.state.getState().listenOnly).toBe(false);
  });

  it('closes with Escape', async () => {
    const { dialog, onClose } = await setup();
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('On Air, says what can change, on the project sections only', async () => {
    const { tab } = await setup({ onAir: true });
    const note = () => screen.queryByRole('note');
    expect(note()).toHaveTextContent(
      'On Air: only the BPM, Tap, and Stop listening work here. Leave On Air for the rest.',
    );
    fireEvent.click(tab('Startup'));
    expect(note()).toBeNull();
    fireEvent.click(tab('Appearance'));
    expect(note()).toBeNull();
  });

  it('says nothing about On Air when Off Air', async () => {
    await setup();
    expect(screen.queryByRole('note')).toBeNull();
  });
});

describe('Settings, Remote', () => {
  const oscPort = () => screen.getByRole('textbox', { name: 'Port' });

  it('lets OSC change with no project open, and Off Air', async () => {
    for (const project of [false, true]) {
      await setup({ section: 'remote', project });
      expect(oscPort()).toBeEnabled();
      cleanup();
    }
  });

  it('holds OSC still On Air', async () => {
    await setup({ section: 'remote', onAir: true });
    expect(oscPort()).toBeDisabled();
  });
});

describe('Settings, Startup', () => {
  it('shows what the application does at start, and changes it at once', async () => {
    const { startApi } = await setup({ section: 'startup' });
    const button = (name: string) => screen.getByRole('button', { name });
    expect(
      screen.getByRole('group', { name: 'When Projoloop starts' }),
    ).toBeVisible();
    expect(
      screen.getByText('Kept on this computer, for every project.'),
    ).toBeVisible();
    expect(button('Show the start screen')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fireEvent.click(button('Reopen the last project'));
    expect(button('Reopen the last project')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(button('Show the start screen')).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(startApi.calls).toEqual(['startup reopen']);
    expect(
      screen.getByText(
        'Reopening a project never starts projection or goes On Air',
      ),
    ).toBeVisible();
  });

  it('reads the choice when the window opens', async () => {
    await setup({ section: 'startup', start: { startup: 'reopen' } });
    expect(
      screen.getByRole('button', { name: 'Reopen the last project' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('Settings, Appearance', () => {
  const radio = (name: string) => screen.getByRole('radio', { name });

  it('shows the theme as three cards, and a choice applies at once', async () => {
    const { themeApi } = await setup({ section: 'appearance' });
    expect(screen.getByRole('radiogroup', { name: 'Theme' })).toBeVisible();
    expect(
      screen
        .getAllByRole('radio')
        .map((entry) => entry.getAttribute('aria-labelledby')),
    ).toEqual([
      'settings-theme-system',
      'settings-theme-standard',
      'settings-theme-contrast',
    ]);
    expect(radio('Standard')).toBeChecked();
    expect(radio('High contrast')).not.toBeChecked();
    expect(radio('Standard')).toHaveAccessibleDescription(
      'Soft relief; idle controls have no line',
    );
    fireEvent.click(radio('High contrast'));
    expect(themeApi.chosen).toEqual(['contrast']);
    expect(root.dataset['theme']).toBe('contrast');
    expect(radio('High contrast')).toBeChecked();
    fireEvent.click(radio('Match the system'));
    expect(themeApi.chosen).toEqual(['contrast', 'system']);
    expect(root.dataset['theme']).toBe('standard');
    expect(
      screen.getByText(
        'Changes the edges of buttons, tiles, and pads; colors, sizes, and layout stay',
      ),
    ).toBeVisible();
  });

  it('Match the system says what it follows now, and shows that sample', async () => {
    await setup({
      section: 'appearance',
      theme: { choice: 'system', system: 'contrast' },
    });
    expect(radio('Match the system')).toBeChecked();
    expect(radio('Match the system')).toHaveAccessibleDescription(
      'Follows Windows or macOS contrast · Now: High contrast',
    );
    const samples = [...document.querySelectorAll('.theme-sample')].map(
      (sample) => sample.className,
    );
    expect(samples).toEqual([
      'theme-sample theme-sample-contrast',
      'theme-sample theme-sample-standard',
      'theme-sample theme-sample-contrast',
    ]);
  });

  it('follows the system before the user is asked', async () => {
    await setup({
      section: 'appearance',
      theme: { choice: null, system: 'standard' },
    });
    expect(radio('Match the system')).toBeChecked();
  });

  it('shows nothing before main answers', () => {
    const theme = createThemeStore(fakeThemeApi().api, root);
    const start = createStartStore(fakeStartApi().api);
    render(
      <SettingsDialog
        section="appearance"
        onSection={() => undefined}
        onClose={() => undefined}
        theme={theme}
        start={start}
        tooltips={createTooltipsStore()}
        quality={createRenderQualityStore()}
        remote={createRemoteStore()}
        osc={createOscStore()}
      />,
    );
    expect(screen.queryByRole('radiogroup')).toBeNull();
  });

  it('sets the wait before the first tooltip: none by default, up to a second', async () => {
    const { tooltips } = await setup({ section: 'appearance' });
    const slider = screen.getByRole('slider', { name: 'Tooltip delay (ms)' });
    expect(slider).toHaveAttribute('min', '0');
    expect(slider).toHaveAttribute('max', '1000');
    expect(slider).toHaveValue('0');
    fireEvent.change(slider, { target: { value: '400' } });
    expect(tooltips.getState()).toBe(400);
    const typed = screen.getByRole('textbox', { name: 'Tooltip delay (ms)' });
    fireEvent.change(typed, { target: { value: '1500' } });
    fireEvent.keyDown(typed, { key: 'Enter' });
    expect(tooltips.getState()).toBe(400);
  });
});

describe('Settings, Render', () => {
  const card = (name: string) => screen.getByRole('radio', { name });

  it('shows Quality as two cards with a picture, Balanced chosen (249)', async () => {
    const { heading } = await setup({ section: 'render' });
    expect(heading()).toHaveTextContent('Render');
    const group = screen.getByRole('radiogroup', { name: 'Quality' });
    expect(within(group).getAllByRole('radio')).toHaveLength(2);
    expect(card('Balanced')).toBeChecked();
    expect(card('High')).toHaveAccessibleDescription(
      'Exact Blur and Glow; small radii cost more',
    );
    expect(card('Balanced')).toHaveAccessibleDescription(
      'Small Blur and Glow cost less; same look',
    );
    expect(screen.queryByRole('radio', { name: 'Fast' })).toBeNull();
    const pictures = [...group.querySelectorAll('.theme-sample img')];
    expect(pictures).toHaveLength(2);
    expect(new Set(pictures.map((img) => img.getAttribute('src'))).size).toBe(
      2,
    );
  });

  it('keeps the step chosen', async () => {
    const { quality } = await setup({ section: 'render' });
    fireEvent.click(card('High'));
    expect(quality.getState()).toBe('high');
    expect(card('High')).toBeChecked();
    fireEvent.click(card('Balanced'));
    expect(quality.getState()).toBe('balanced');
  });

  it('shows Frame rate at 60, and keeps 30 once chosen (238)', async () => {
    const { frameRate } = await setup({ section: 'render' });
    const group = screen.getByRole('group', { name: 'Frame rate' });
    const choice = (name: string) =>
      within(group).getByRole('button', { name });
    expect(choice('60 fps')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(choice('30 fps'));
    expect(frameRate.getState()).toBe(30);
    expect(choice('30 fps')).toHaveAttribute('aria-pressed', 'true');
    expect(
      screen.getByText(
        'Most frames drawn a second, never above the screen’s rate; 30 halves the work',
      ),
    ).toBeVisible();
  });

  it('shows Video decoding at CPU, and keeps GPU once chosen (237)', async () => {
    const { videoDecoding } = await setup({ section: 'render' });
    const group = screen.getByRole('group', { name: 'Video decoding' });
    const choice = (name: string) =>
      within(group).getByRole('button', { name });
    expect(choice('CPU')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(choice('GPU'));
    expect(videoDecoding.getState()).toBe('gpu');
    expect(choice('GPU')).toHaveAttribute('aria-pressed', 'true');
    expect(choice('CPU')).toHaveAttribute('aria-pressed', 'false');
    expect(
      screen.getByText(
        'CPU keeps videos smooth while the GPU is busy, at about half a core per 1080p video; it cannot decode H.265, so choose GPU for those; applies at the next start',
      ),
    ).toBeVisible();
  });

  it('sets the custom shaders per scene from 1 to 8, 2 by default', async () => {
    const { shaderLimit } = await setup({ section: 'render' });
    const slider = screen.getByRole('slider', {
      name: 'Custom shaders per scene',
    });
    expect(slider).toHaveAttribute('min', '1');
    expect(slider).toHaveAttribute('max', '8');
    expect(slider).toHaveValue('2');
    fireEvent.change(slider, { target: { value: '5' } });
    expect(shaderLimit.getState()).toBe(5);
    expect(
      screen.getByText(
        'Each Custom shader costs its own GPU time; more than 2 at once is not measured',
      ),
    ).toBeVisible();
  });

  it('lets output windows close On Air by default, and keeps them open once unchecked', async () => {
    const { outputClose } = await setup({ section: 'render' });
    const box = screen.getByRole('checkbox', {
      name: 'Close output windows On Air',
    });
    expect(box).toBeChecked();
    expect(
      screen.getByText(
        'Off: Alt+F4, Esc and the taskbar cannot close an output On Air; Stop and Off Air still can',
      ),
    ).toBeVisible();
    fireEvent.click(box);
    expect(outputClose.getState()).toBe(false);
    expect(box).not.toBeChecked();
  });

  it('shows the performance graph off, and keeps it on once checked', async () => {
    const { perfGraph } = await setup({ section: 'render' });
    const box = screen.getByRole('checkbox', { name: 'Performance graph' });
    expect(box).not.toBeChecked();
    fireEvent.click(box);
    expect(perfGraph.getState()).toBe(true);
    expect(box).toBeChecked();
  });

  it('shows without a project, and On Air with no note', async () => {
    await setup({ section: 'render', project: false });
    expect(screen.getByRole('heading', { level: 4 })).toHaveTextContent(
      'Render',
    );
    cleanup();
    await setup({ section: 'render', onAir: true });
    expect(screen.getByRole('heading', { level: 4 })).toHaveTextContent(
      'Render',
    );
    expect(screen.queryByRole('note')).toBeNull();
  });
});

describe('the Settings sections', () => {
  it('are the project’s two, Controllers first, then this computer’s four', () => {
    expect(PROJECT_SECTIONS).toEqual(['controllers', 'beat']);
    expect(FIRST_SECTION).toBe('controllers');
    expect(needsProject('controllers')).toBe(true);
    expect(COMPUTER_SECTIONS).toEqual([
      'startup',
      'appearance',
      'render',
      'remote',
    ]);
    expect(needsProject('render')).toBe(false);
    expect(needsProject('beat')).toBe(true);
    expect(needsProject('startup')).toBe(false);
    expect(needsProject('appearance')).toBe(false);
  });

  it('show Appearance in place of a project section when no project is open', () => {
    expect(shownSection('beat', false)).toBe('appearance');
    expect(shownSection('beat', true)).toBe('beat');
    expect(shownSection('startup', false)).toBe('startup');
    expect(shownSection('appearance', true)).toBe('appearance');
  });
});

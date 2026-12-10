import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  expect,
  type ElectronApplication,
  type Page,
  type Worker,
} from '@playwright/test';
import {
  answerDialogs,
  brightness,
  colorsAt,
  colorsIn,
  createProject,
  openTab,
  previewDrawn,
} from './launch';
import { openOwnApp, releaseApp, test } from './shared-app';

let parent: string;
let app: ElectronApplication;
let page: Page;

const settingsFile = () => path.join(parent, 'Data', 'machine-settings.json');

async function kept(): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(settingsFile(), 'utf8')) as Record<
    string,
    unknown
  >;
}

async function start(): Promise<void> {
  ({ app, page } = await openOwnApp({ dataFolder: path.join(parent, 'Data') }));
  await answerDialogs(app, { folder: path.join(parent, 'Show') });
}

test.beforeAll(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-shader-'));
  await start();
  await createProject(page, path.join(parent, 'Show'));
  await keepContexts();
});

interface Kept {
  zzGl: WebGL2RenderingContext[];
  zzExt: (WEBGL_lose_context | null)[];
}

const isRender = (worker: Worker) => worker.url().includes('render-worker');

async function renderWorker(): Promise<Worker> {
  await expect.poll(() => page.workers().some(isRender)).toBe(true);
  const found = page.workers().find(isRender);
  if (!found) throw new Error('No render worker.');
  return found;
}

async function keepContexts(): Promise<void> {
  await (
    await renderWorker()
  ).evaluate(() => {
    const kept = globalThis as unknown as Kept;
    kept.zzGl = [];
    const proto = WebGL2RenderingContext.prototype;
    const original = Object.getOwnPropertyDescriptor(proto, 'useProgram')
      ?.value as (program: WebGLProgram | null) => void;
    proto.useProgram = function (
      this: WebGL2RenderingContext,
      program: WebGLProgram | null,
    ) {
      if (!kept.zzGl.includes(this)) kept.zzGl.push(this);
      original.call(this, program);
    };
  });
}

async function contexts(change: 'lose' | 'restore'): Promise<void> {
  await (
    await renderWorker()
  ).evaluate((lose) => {
    const kept = globalThis as unknown as Kept;
    if (lose) {
      kept.zzExt = kept.zzGl.map((gl) => gl.getExtension('WEBGL_lose_context'));
    }
    for (const ext of kept.zzExt) {
      if (lose) ext?.loseContext();
      else ext?.restoreContext();
    }
  }, change === 'lose');
}

test.afterAll(async () => {
  await releaseApp();
  await rm(parent, { recursive: true, force: true });
});

const CENTER: [number, number][] = [[0.5, 0.5]];
const CORNERS: [number, number][] = [
  [0.02, 0.03],
  [0.98, 0.03],
  [0.02, 0.97],
  [0.98, 0.97],
];

const read = (points: [number, number][]) =>
  brightness(app, page, 'Scene 1', points);

async function addLayer(source: string): Promise<void> {
  await page.getByRole('button', { name: 'Add layer' }).click();
  await page
    .getByRole('dialog', { name: 'Add layer' })
    .getByRole('button', { name: source, exact: true })
    .click();
}

test('a new Custom shader layer draws the starter, moving', async () => {
  await previewDrawn(page);
  expect(Math.max(...(await read(CORNERS)))).toBeGreaterThan(200);
  await addLayer('Custom shader');
  await expect
    .poll(async () => Math.max(...(await read(CORNERS))))
    .toBeLessThan(30);
  const seen = new Set<number>();
  await expect
    .poll(async () => {
      for (const value of await read(CENTER)) seen.add(value);
      return Math.max(...seen) - Math.min(...seen);
    })
    .toBeGreaterThan(100);
});

const UV = `void mainImage(out vec4 c, in vec2 p) {
  vec2 uv = p / iResolution.xy;
  c = vec4(uv.x, uv.y, 0.0, 1.0);
}`;
const WRONG = `void mainImage(out vec4 c, in vec2 p) {
  c = wav;
}`;
const CLEAR = `void main() {
  gl_FragColor = vec4(0.0);
}`;
const RED = `void main() {
  gl_FragColor = vec4(1.0, 0.0, 0.0, 1.0);
}`;

const inspector = () => page.getByRole('complementary', { name: 'Inspector' });
const code = () => inspector().getByRole('textbox', { name: 'Code' });
const apply = () => inspector().getByRole('button', { name: 'Apply' });

const ends = () =>
  colorsAt(app, page, 'Scene 1', [
    [0.03, 0.04],
    [0.97, 0.96],
  ]).then((colors) => colors.map(([red, green]) => [red, green]));

async function standsUp(): Promise<void> {
  await expect
    .poll(async () => {
      const [[topRed, topGreen], [lowRed, lowGreen]] = (await ends()) as [
        [number, number],
        [number, number],
      ];
      return topRed < 40 && topGreen > 215 && lowRed > 215 && lowGreen < 40;
    })
    .toBe(true);
}

test('applied code fills the picture the Shadertoy way up, also at Half detail', async () => {
  await openTab(page, 'Source');
  await code().fill(UV);
  await expect(
    inspector().getByText('Draft shown in the preview'),
  ).toBeVisible();
  await standsUp();
  await apply().click();
  await expect(apply()).toHaveCount(0);
  await standsUp();
  await inspector().getByRole('button', { name: 'Half' }).click();
  await page.waitForTimeout(400);
  await standsUp();
  await inspector().getByRole('button', { name: 'Full' }).click();
});

test('a compiler error names its line, keeps Apply off and the picture', async () => {
  await code().fill(WRONG);
  await expect(inspector().getByRole('alert')).toContainText('Line 2');
  await expect(apply()).toHaveAttribute('aria-disabled', 'true');
  await standsUp();
  await inspector().getByRole('button', { name: 'Cancel' }).click();
  await expect(code()).toHaveValue(UV);
});

test('plain GLSL keeps its alpha: clear code shows the layer below', async () => {
  await code().fill(CLEAR);
  await expect(inspector().getByText(/Plain GLSL/)).toBeVisible();
  await apply().click();
  await expect
    .poll(async () => Math.max(...(await read(CORNERS))))
    .toBeGreaterThan(200);
});

test('Open file brings a code file in as the draft', async () => {
  await inspector()
    .locator('input[type=file]')
    .setInputFiles({
      name: 'red.frag',
      mimeType: 'text/plain',
      buffer: Buffer.from(RED.replaceAll('\n', '\r\n')),
    });
  await expect(code()).toHaveValue(RED);
  await apply().click();
  await expect
    .poll(async () => (await colorsAt(app, page, 'Scene 1', CENTER))[0])
    .toEqual([255, 0, 0]);
});

const VARIABLES = `#define COUNT 2
const float level = 1.0;
const vec3 tint = vec3(0.0, 1.0, 0.0);
float marks[COUNT];
void mainImage(out vec4 c, in vec2 p) {
  marks[0] = level;
  c = vec4(tint * marks[0], 1.0);
}`;

const center = async () => (await colorsAt(app, page, 'Scene 1', CENTER))[0];

async function setValue(name: string, value: string): Promise<void> {
  const field = inspector().getByRole('textbox', { name, exact: true });
  await field.fill(value);
  await field.press('Enter');
}

test('a ticked variable drives the picture; unticked, the code’s value is back', async () => {
  await code().fill(VARIABLES);
  await apply().click();
  await expect.poll(center).toEqual([0, 255, 0]);
  const list = inspector().getByRole('group', { name: 'Variables' });
  await expect(list).toContainText('COUNTThe code needs a fixed value here');
  await expect(list.getByRole('checkbox')).toHaveCount(2);
  const tick = (name: string) => list.getByRole('checkbox', { name });
  await tick('level').check();
  await setValue('level', '0');
  await expect.poll(center).toEqual([0, 0, 0]);
  await tick('tint').check();
  await setValue('tint', '#FF0000');
  await setValue('level', '1');
  await expect.poll(center).toEqual([255, 0, 0]);
  await tick('level').uncheck();
  await tick('tint').uncheck();
  await expect.poll(center).toEqual([0, 255, 0]);
  await expect(inspector().getByRole('alert')).toHaveCount(0);
});

const COUNTS = `void mainImage(out vec4 c, in vec2 p) {
  vec4 was = texelFetch(iChannel0, ivec2(p), 0);
  vec4 other = texelFetch(iChannel1, ivec2(p), 0);
  c = iFrame == 0
    ? vec4(0.0)
    : vec4(mod(was.r + 1.0, 64.0), mod(was.g + 0.25, 16.0), other.r, 1.0);
}`;
const COPIES = `void mainImage(out vec4 c, in vec2 p) {
  c = texelFetch(iChannel0, ivec2(p), 0);
}`;
const JUDGES = `void mainImage(out vec4 c, in vec2 p) {
  vec4 a = texelFetch(iChannel0, ivec2(p), 0);
  vec4 b = texelFetch(iChannel1, ivec2(p), 0);
  float n = float(iFrame);
  bool counted = n > 30.0 && a.r == mod(n, 64.0);
  bool summed = abs(a.g - mod(0.25 * n, 16.0)) < 0.01;
  bool sameFrame = b.r == a.r;
  bool lastFrame = a.b == mod(n - 1.0, 64.0);
  c = vec4(float(counted), float(summed && sameFrame), float(lastFrame), 1.0);
}`;
const STRIPES = `void mainImage(out vec4 c, in vec2 p) {
  c = vec4(mod(floor(p.x), 2.0) * 4.0);
}`;
const BETWEEN = `void mainImage(out vec4 c, in vec2 p) {
  vec2 at = vec2(floor(p.x) + 1.0, p.y) / iResolution.xy;
  bool mixed = abs(texture(iChannel0, at).r - 2.0) < 0.01;
  c = vec4(float(!mixed), float(mixed), 0.0, 1.0);
}`;
const FIRST_2D = `void mainImage(out vec4 c, in vec2 p) {
  c = vec4(texelFetch(iChannel0, ivec2(0), 0).rgb, 1.0);
}`;
const FIRST_3D = `void mainImage(out vec4 c, in vec2 p) {
  c = vec4(texelFetch(iChannel0, ivec3(0), 0).rgb, 1.0);
}`;

const boxButton = (name: string) =>
  inspector().getByRole('button', { name, exact: true });

async function pick(list: string, line: string): Promise<void> {
  await inspector().getByRole('combobox', { name: list }).click();
  await page.getByRole('option', { name: line, exact: true }).click();
}

const near = (color: number[] | undefined, wanted: number[]): boolean =>
  color !== undefined &&
  wanted.every((value, at) => Math.abs((color[at] ?? -9) - value) <= 2);

test('buffers keep values past 1 from frame to frame, in draw order, and start over when remade', async () => {
  await boxButton('Buffer').click();
  await code().fill(COUNTS);
  await pick('iChannel0 reads', 'Buffer A');
  await boxButton('Buffer').click();
  await code().fill(COPIES);
  await pick('iChannel0 reads', 'Buffer A');
  await boxButton('Buffer A').click();
  await pick('iChannel1 reads', 'Buffer B');
  await boxButton('Image').click();
  await code().fill(JUDGES);
  await pick('iChannel0 reads', 'Buffer A');
  await pick('iChannel1 reads', 'Buffer B');
  await expect(
    inspector().getByText('Draft shown in the preview'),
  ).toBeVisible();
  await expect.poll(center).toEqual([255, 255, 255]);
  await apply().click();
  await expect(apply()).toHaveCount(0);
  await expect.poll(center).toEqual([255, 255, 255]);
  await inspector().getByRole('button', { name: 'Half' }).click();
  await page.waitForTimeout(400);
  await expect.poll(center).toEqual([255, 255, 255]);
  await inspector().getByRole('button', { name: 'Full' }).click();
  await page.waitForTimeout(400);
  await expect.poll(center).toEqual([255, 255, 255]);
  await page.getByRole('button', { name: /^Hide Layer 2/ }).click();
  await expect.poll(center).not.toEqual([255, 255, 255]);
  await page.getByRole('button', { name: /^Show Layer 2/ }).click();
  await expect.poll(center).toEqual([255, 255, 255]);
});

test('a lost context holds the shader with buffers; Run again before it is back refuses nothing, and it counts from frame 0 once back', async () => {
  await expect.poll(center).toEqual([255, 255, 255]);
  await contexts('lose');
  const warning = page.getByRole('alert').filter({ hasText: 'held off' });
  await expect(warning).toContainText('1 custom shader is held off');
  await expect.poll(center).not.toEqual([255, 255, 255]);
  await warning.getByRole('button', { name: 'Run again' }).click();
  await page.waitForTimeout(500);
  await expect(page.getByText('not available on this computer')).toHaveCount(0);
  await contexts('restore');
  await expect.poll(center).toEqual([255, 255, 255]);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('a buffer read between two pixels is mixed at Linear, not at Nearest', async () => {
  await boxButton('Buffer A').click();
  await code().fill(STRIPES);
  await boxButton('Image').click();
  await code().fill(BETWEEN);
  await expect.poll(center).toEqual([0, 255, 0]);
  await pick('iChannel0 filter', 'Nearest');
  await expect.poll(center).toEqual([255, 0, 0]);
  await pick('iChannel0 filter', 'Linear');
  await expect.poll(center).toEqual([0, 255, 0]);
});

const SHARED = `float gain() {
  return 0.25;
}`;
const FEEDS = `void mainImage(out vec4 c, in vec2 p) {
  vec2 uv = p / iResolution.xy;
  vec4 was = texture(iChannel0, uv);
  vec3 at = vec3(uv, 0.3);
  float near = textureLod(iChannel1, at, 0.0).r;
  float far = textureLod(iChannel1, at + vec3(1.0, 2.0, 3.0), 0.0).r;
  float soft = texture(iChannel1, at).r;
  bool turned = abs(near - far) < 0.01 && soft >= 0.0;
  c = iFrame == 0
    ? vec4(0.0)
    : vec4(min(was.r + gain(), 8.0), float(turned), float(iTimeDelta > 0.0), 1.0);
}`;
const SHOWS = `void mainImage(out vec4 c, in vec2 p) {
  vec2 uv = p / iResolution.xy;
  vec4 a = texture(iChannel0, uv);
  float grain = texture(iChannel1, uv).r;
  c = vec4(float(a.r >= 8.0 * gain() * 4.0), a.g, a.b * float(grain >= 0.0), 1.0);
}`;

test('a shader with the first shader’s needs runs: Common, a buffer reading itself and Noise 3D, a picture reading it and Noise 2D', async () => {
  await boxButton('Buffer B').click();
  await inspector().getByRole('button', { name: 'Remove Buffer B' }).click();
  await inspector().getByRole('button', { name: 'Confirm?' }).click();
  await boxButton('Common').click();
  await code().fill(SHARED);
  await boxButton('Buffer A').click();
  await code().fill(FEEDS);
  await pick('iChannel0 reads', 'Buffer A');
  await pick('iChannel1 reads', 'Noise 3D');
  await expect(
    inspector().getByRole('combobox', { name: 'iChannel1 filter' }),
  ).toHaveText('Mipmap');
  await expect(
    inspector().getByRole('combobox', { name: 'iChannel1 wrap' }),
  ).toHaveText('Repeat');
  await boxButton('Image').click();
  await code().fill(SHOWS);
  await pick('iChannel0 reads', 'Buffer A');
  await pick('iChannel1 reads', 'Noise 2D');
  await expect.poll(center).toEqual([255, 255, 255]);
});

test('the noise pictures hold the bytes the app makes, Noise 2D and Noise 3D apart', async () => {
  await code().fill(FIRST_2D);
  await pick('iChannel0 reads', 'Noise 2D');
  await expect.poll(async () => near(await center(), [89, 33, 129])).toBe(true);
  await code().fill(FIRST_3D);
  await expect(inspector().getByRole('alert')).toContainText('Image, line 2');
  await pick('iChannel0 reads', 'Noise 3D');
  await expect
    .poll(async () => near(await center(), [170, 165, 110]))
    .toBe(true);
  await apply().click();
  await expect(apply()).toHaveCount(0);
  await expect(inspector().getByRole('alert')).toHaveCount(0);
});

const MOUSE = `void mainImage(out vec4 c, in vec2 p) {
  vec2 m = iMouse.xy / iResolution.xy;
  c = vec4(m.x, m.y, iMouse.z > 0.0 ? 1.0 : 0.0, 1.0);
}`;

async function onPreview(x: number, fromTop: number) {
  const box = await page
    .getByRole('img', { name: 'Preview of Scene 1' })
    .boundingBox();
  if (!box) throw new Error('The preview has no place on screen.');
  return [box.x + box.width * x, box.y + box.height * fromTop] as const;
}

const mouseIs = (wanted: number[]) =>
  expect.poll(async () => near(await center(), wanted)).toBe(true);

test('the mouse of a Custom shader: a drag on the preview, a typed place, a phone’s pad and its silence', async () => {
  test.setTimeout(60_000);
  await code().fill(MOUSE);
  await apply().click();
  await expect(apply()).toHaveCount(0);
  await mouseIs([0, 0, 0]);
  await expect(
    inspector().getByText('Drag on preview: move the mouse'),
  ).toBeVisible();

  await page.mouse.move(...(await onPreview(0.25, 0.25)));
  await page.mouse.down();
  await expect(page.locator('.mouse-ring')).toBeVisible();
  await mouseIs([64, 191, 255]);
  await page.mouse.move(...(await onPreview(0.75, 0.75)), { steps: 4 });
  await mouseIs([191, 64, 255]);
  await page.mouse.up();
  await expect(page.locator('.mouse-ring')).toHaveCount(0);
  await mouseIs([191, 64, 0]);

  await setValue('Mouse X (%)', '10');
  await mouseIs([26, 64, 0]);

  await page.mouse.move(...(await onPreview(0.5, 0.5)));
  const show = await page
    .getByRole('button', { name: 'Show on display…' })
    .boundingBox();
  if (!show) throw new Error('Show on display is not on screen.');
  await page.mouse.click(show.x + show.width / 2, show.y + show.height / 2);
  const display = page.getByRole('dialog', { name: 'Show on display' });
  await display.getByRole('button', { name: 'Close' }).click();
  await expect(display).toHaveCount(0);
  await setValue('Mouse X (%)', '20');
  await mouseIs([51, 64, 0]);

  const settings = page.getByRole('dialog', { name: 'Settings' });
  const openRemote = async () => {
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await settings
      .getByRole('navigation', { name: 'Settings sections' })
      .getByRole('button', { name: 'Remote' })
      .click();
  };
  await openRemote();
  const phone = settings.getByRole('group', { name: 'Run from a phone' });
  await phone.getByRole('button', { name: 'On', exact: true }).click();
  await settings.getByRole('button', { name: 'Show code' }).click();
  const url = new URL(await settings.locator('.phone-address').innerText());
  const token = url.searchParams.get('t') ?? '';
  const shown = await fetch(`${url.origin}/events?t=${token}`);
  if (!shown.body) throw new Error('No stream.');
  const reader = shown.body.getReader();
  const first = new TextDecoder().decode((await reader.read()).value);
  await reader.cancel();
  const { mice } = JSON.parse(first.slice(first.indexOf('{'))) as {
    mice: { id: string; name: string; aspect: number; note: string }[];
  };
  const [mouse] = mice;
  if (!mouse || mice.length !== 1) throw new Error('One pad was expected.');
  expect(mouse.name).toMatch(/^Scene 1 · /);
  expect(mouse.aspect).toBeGreaterThan(1);
  await settings.getByRole('button', { name: 'Close' }).click();

  const finger = (body: object) =>
    fetch(`${url.origin}/mouse`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-projoloop-token': token,
      },
      body: JSON.stringify({ kind: 'mouse', ...body }),
    }).then((answer) => answer.status);
  expect(await finger({ source: 'gone', x: 1, y: 1, down: true })).toBe(204);
  expect(await finger({ source: mouse.id, x: 0.5, y: 0.5, down: true })).toBe(
    204,
  );
  await mouseIs([128, 128, 255]);
  await expect
    .poll(async () => near(await center(), [128, 128, 0]), { timeout: 6000 })
    .toBe(true);
  expect(await finger({ source: mouse.id, x: 2, y: 0.5, down: true })).toBe(
    400,
  );

  await openRemote();
  await phone.getByRole('button', { name: 'Off', exact: true }).click();
  await settings.getByRole('button', { name: 'Close' }).click();
});

test('a scene takes two Custom shaders, the card is off for a third', async () => {
  await addLayer('Custom shader');
  await page.getByRole('button', { name: 'Add layer' }).click();
  const picker = page.getByRole('dialog', { name: 'Add layer' });
  await expect(
    picker.getByRole('button', { name: /^Custom shader/ }),
  ).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Escape');
  await expect(picker).toHaveCount(0);
});

async function stillStandsUp(
  card: ReturnType<Page['getByRole']>,
): Promise<void> {
  const art = card.locator('.card-art');
  await expect(art).toHaveAttribute('style', /blob:/);
  const named = async () =>
    (
      await colorsIn(app, art, [
        [0.05, 0.1],
        [0.95, 0.9],
      ])
    ).map(([red, green]) => {
      if (green > red + 50) return 'green';
      if (red > green + 50) return 'red';
      return `${String(red)},${String(green)}`;
    });
  await expect.poll(named).toEqual(['green', 'red']);
}

async function allRed(): Promise<void> {
  await expect
    .poll(async () =>
      (await ends()).every(([red, green]) => red > 215 && green < 40),
    )
    .toBe(true);
}

async function applyCode(written: string): Promise<void> {
  await code().fill(written);
  await apply().click();
  await expect(apply()).toHaveCount(0);
}

test('a Custom shader saved as a preset, with its still, comes back from the Preset row and the Saved shaders category', async () => {
  await expect(
    page.getByRole('alert').filter({ hasText: 'held off' }),
  ).toHaveCount(0);
  await openTab(page, 'Source');
  await applyCode(UV);
  await standsUp();
  await inspector().getByRole('button', { name: 'Save as preset' }).click();
  await expect(inspector().getByRole('textbox', { name: 'Name' })).toHaveValue(
    'Shader 1',
  );
  await inspector().getByRole('button', { name: 'Save', exact: true }).click();
  const folder = path.join(
    parent,
    'Data',
    'Presets',
    'Mine',
    'generated.shader',
  );
  await expect
    .poll(() =>
      readFile(path.join(folder, 'Shader 1.webp')).then(
        (still) => still.subarray(8, 12).toString('latin1'),
        () => '',
      ),
    )
    .toBe('WEBP');
  const saved = JSON.parse(
    await readFile(path.join(folder, 'Shader 1.json'), 'utf8'),
  ) as { shader: { code: string } };
  expect(saved.shader.code).toBe(UV);

  await applyCode(RED);
  await allRed();
  await inspector().getByRole('combobox', { name: 'Preset' }).click();
  await page.getByRole('option', { name: 'Shader 1' }).click();
  await standsUp();
  await expect(code()).toHaveValue(RED);
  await inspector().getByRole('button', { name: 'Apply' }).click();
  await expect(code()).toHaveValue(UV);

  await page.getByRole('button', { name: 'Add layer' }).click();
  const adding = page.getByRole('dialog', { name: 'Add layer' });
  await adding.getByRole('button', { name: '1 saved' }).click();
  await expect(
    adding.getByRole('button', { name: 'Shader 1' }),
  ).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Escape');
  await expect(adding).toHaveCount(0);

  await applyCode(RED);
  await allRed();
  await inspector().getByRole('button', { name: 'Change source…' }).click();
  const changing = page.getByRole('dialog', { name: 'Change source' });
  await changing.getByRole('button', { name: '1 saved' }).click();
  const card = changing.getByRole('button', { name: 'Shader 1' });
  await stillStandsUp(card);
  await card.hover();
  await expect(changing.getByRole('region', { name: 'Preview' })).toContainText(
    'Shader 1',
  );
  await card.click();
  await expect(changing).toHaveCount(0);
  await expect(code()).toHaveValue(UV);
  await standsUp();
});

test('a mark found at start holds the shaders until Run again, then comes off', async () => {
  await applyCode(
    'void mainImage(out vec4 c, in vec2 p) { c = vec4(0.0, 0.0, 0.0, 1.0); }',
  );
  await expect.poll(async () => (await kept())['shadersTrying']).not.toBe(true);
  await expect(page.getByRole('group', { name: 'Save status' })).toHaveText(
    /Saved/,
  );
  await releaseApp();
  await writeFile(
    settingsFile(),
    JSON.stringify({ ...(await kept()), shadersTrying: true }),
  );
  await start();
  await page.getByRole('button', { name: 'Open project Show' }).click();
  const warning = page.getByRole('alert').filter({ hasText: 'held off' });
  await expect(warning).toContainText('2 custom shaders are held off');
  await expect
    .poll(async () => Math.max(...(await read(CORNERS))))
    .toBeGreaterThan(200);
  expect((await kept())['shadersTrying']).toBe(true);
  await warning.getByRole('button', { name: 'Run again' }).click();
  await expect(warning).toHaveCount(0);
  await expect
    .poll(async () => Math.max(...(await read(CORNERS))))
    .toBeLessThan(30);
  await expect.poll(async () => (await kept())['shadersTrying']).not.toBe(true);
});

test('a saved shader’s still comes back from disk after a restart', async () => {
  await page.getByRole('button', { name: 'Add layer' }).click();
  const adding = page.getByRole('dialog', { name: 'Add layer' });
  await adding.getByRole('button', { name: '1 saved' }).click();
  await stillStandsUp(adding.getByRole('button', { name: 'Shader 1' }));
  await page.keyboard.press('Escape');
  await expect(adding).toHaveCount(0);
});

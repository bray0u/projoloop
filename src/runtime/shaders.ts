import { BLEND_FUNCTIONS } from '../effects/blend-wgsl';
import { HISTORY_BLENDS, MODE } from '../effects/history';
import { SHAPE_POINTS } from '../domain/projection';
import { CELL_TRIANGLES } from '../domain/mesh';

export const FULL_FRAME = /* wgsl */ `
struct Frame {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
};

@vertex fn vertex(@builtin(vertex_index) index: u32) -> Frame {
  var corners = array<vec2f, 3>(vec2f(-1, -1), vec2f(3, -1), vec2f(-1, 3));
  var frame: Frame;
  frame.position = vec4f(corners[index], 0, 1);
  frame.uv = corners[index] * vec2f(0.5, -0.5) + 0.5;
  return frame;
}`;

export const GRADIENT_SHADER = /* wgsl */ `${FULL_FRAME}

struct Gradient {
  head: vec4f,
  center_uv: vec2f,
  angle_radians: f32,
  radius_heights: f32,
  positions: array<vec4f, 4>,
  colors: array<vec4f, 16>,
};
@group(0) @binding(0) var<uniform> gradient: Gradient;

fn stopPosition(index: u32) -> f32 {
  return gradient.positions[index / 4u][index % 4u];
}

fn along(uv: vec2f) -> f32 {
  let kind = u32(gradient.head.x);
  let aspect = gradient.head.w;
  let angle = gradient.angle_radians;
  if (kind == 0u) {
    let direction = vec2f(cos(angle), sin(angle));
    let point = (uv - vec2f(0.5)) * vec2f(aspect, 1);
    let span = abs(direction.x) * aspect + abs(direction.y);
    return dot(point, direction) / span + 0.5;
  }
  let point = (uv - gradient.center_uv) * vec2f(aspect, 1);
  if (kind == 1u) {
    return length(point) / max(gradient.radius_heights, 0.000001);
  }
  return fract((atan2(point.y, point.x) - angle) / 6.283185307179586);
}

fn repeated(t: f32) -> f32 {
  let mode = u32(gradient.head.y);
  let first = stopPosition(0u);
  let span = stopPosition(u32(gradient.head.z) - 1u) - first;
  if (mode == 0u || span <= 0.000001) { return clamp(t, 0, 1); }
  let cycle = (t - first) / span;
  if (mode == 1u) { return first + fract(cycle) * span; }
  return first + (1 - abs(fract(cycle * 0.5) * 2 - 1)) * span;
}

fn decoded(encoded: vec3f) -> vec3f {
  let low = encoded / 12.92;
  let high = pow((encoded + 0.055) / 1.055, vec3f(2.4));
  return select(high, low, encoded <= vec3f(0.04045));
}

fn colorAt(t: f32) -> vec4f {
  let count = u32(gradient.head.z);
  var color = gradient.colors[0];
  for (var index = 1u; index < count; index++) {
    let start = stopPosition(index - 1u);
    let end = stopPosition(index);
    if (t >= end) {
      color = gradient.colors[index];
    } else if (t > start) {
      color = mix(gradient.colors[index - 1u], gradient.colors[index], (t - start) / (end - start));
    }
  }
  return color;
}

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let mixed = colorAt(repeated(along(frame.uv)));
  if (mixed.a <= 0) { return vec4f(0); }
  return vec4f(decoded(mixed.rgb / mixed.a) * mixed.a, mixed.a);
}`;

export const PICTURE_SHADER = /* wgsl */ `${FULL_FRAME}

struct Pictures {
  scales: vec4f,
  mirror: vec4f,
  weights: vec4f,
}

@group(0) @binding(0) var<uniform> pictures: Pictures;
@group(1) @binding(0) var pictureSampler: sampler;
@group(1) @binding(1) var first: texture_2d<f32>;
@group(1) @binding(2) var second: texture_2d<f32>;

fn placed(picture: texture_2d<f32>, uv: vec2f, scale: vec2f) -> vec4f {
  let at = (uv - vec2f(0.5)) / scale + vec2f(0.5);
  let color = textureSampleLevel(picture, pictureSampler, at, 0);
  let inside = all(at >= vec2f(0)) && all(at <= vec2f(1));
  return select(vec4f(0), vec4f(color.rgb * color.a, color.a), inside);
}

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  var uv = frame.uv;
  if (pictures.mirror.x > 0.5) { uv.x = 1 - uv.x; }
  let a = placed(first, uv, pictures.scales.xy);
  let b = placed(second, uv, pictures.scales.zw);
  let w = pictures.weights;
  return vec4f(a.rgb * w.x + b.rgb * w.z, a.a * w.y + b.a * w.w);
}`;

export const SOLID_COLOR_SHADER = /* wgsl */ `${FULL_FRAME}

@group(0) @binding(0) var<uniform> color: vec4f;

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  return color;
}`;

export const COMPOSITE_SHADER = /* wgsl */ `${FULL_FRAME}

@group(0) @binding(0) var layer: texture_2d<f32>;
@group(0) @binding(1) var backdrop: texture_2d<f32>;
struct Settings {
  opacity: f32,
  mode: f32,
};
@group(1) @binding(0) var<uniform> settings: Settings;

${BLEND_FUNCTIONS}

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let at = vec2i(frame.position.xy);
  let source = textureLoad(layer, at, 0) * settings.opacity;
  let below = textureLoad(backdrop, at, 0);
  let mode = u32(settings.mode);
  let blended = mixed(mode, straight(below), straight(source));
  let rgb = (1 - source.a) * below.rgb
    + (1 - below.a) * source.rgb
    + source.a * below.a * blended;
  return vec4f(rgb, source.a + below.a * (1 - source.a));
}`;

export const PRESENT_SHADER = /* wgsl */ `${FULL_FRAME}

@group(0) @binding(0) var sceneSampler: sampler;
@group(0) @binding(1) var scene: texture_2d<f32>;

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  return vec4f(textureSampleLevel(scene, sceneSampler, frame.uv, 0).rgb, 1);
}`;

export const HAND_SHADER = /* wgsl */ `${FULL_FRAME}

@group(0) @binding(0) var handed: texture_2d<f32>;

fn encoded(linear: vec3f) -> vec3f {
  let low = linear * 12.92;
  let high = 1.055 * pow(linear, vec3f(1.0 / 2.4)) - 0.055;
  return select(high, low, linear <= vec3f(0.0031308));
}

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let picked = textureLoad(handed, vec2i(frame.position.xy), 0);
  let alpha = clamp(picked.a, 0, 1);
  var straight = vec3f(0);
  if (picked.a > 0) {
    straight = clamp(picked.rgb / picked.a, vec3f(0), vec3f(1));
  }
  return vec4f(encoded(straight) * alpha, alpha);
}`;

export const SHRINK_SHADER = /* wgsl */ `${FULL_FRAME}

@group(0) @binding(0) var halve: sampler;
@group(0) @binding(1) var picture: texture_2d<f32>;

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let center = 2.0 * frame.position.xy / vec2f(textureDimensions(picture));
  return textureSampleLevel(picture, halve, center, 0);
}`;

export const SOFT_SHRINK_SHADER = /* wgsl */ `${FULL_FRAME}

@group(0) @binding(0) var halve: sampler;
@group(0) @binding(1) var picture: texture_2d<f32>;

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let size = vec2f(textureDimensions(picture));
  let center = 2.0 * frame.position.xy / size;
  let side = 0.75 / size;
  return 0.25 * (
    textureSampleLevel(picture, halve, center - side, 0)
    + textureSampleLevel(picture, halve, center + vec2f(side.x, -side.y), 0)
    + textureSampleLevel(picture, halve, center + vec2f(-side.x, side.y), 0)
    + textureSampleLevel(picture, halve, center + side, 0)
  );
}`;

export const SOFT_BELL_SHADER = /* wgsl */ `${FULL_FRAME}

struct Bell {
  way: vec2f,
  width: f32,
  reach: f32,
};
@group(0) @binding(0) var pairs: sampler;
@group(0) @binding(1) var picture: texture_2d<f32>;
@group(1) @binding(0) var<uniform> bell: Bell;

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let step = bell.way / vec2f(textureDimensions(picture));
  let reach = i32(bell.reach);
  let spread = 2.0 * max(bell.width * bell.width, 1e-6);
  var sum = textureSampleLevel(picture, pairs, frame.uv, 0);
  var total = 1.0;
  for (var i = 1; i <= reach; i += 2) {
    let near = exp(-f32(i * i) / spread);
    let far = select(0.0, exp(-f32((i + 1) * (i + 1)) / spread), i < reach);
    let weight = near + far;
    let place = (f32(i) + select(0.0, far / weight, weight > 0.0)) * step;
    sum += (textureSampleLevel(picture, pairs, frame.uv + place, 0)
      + textureSampleLevel(picture, pairs, frame.uv - place, 0)) * weight;
    total += 2.0 * weight;
  }
  return sum / total;
}`;

const SHAPE_ARRAY = `array<vec4f, ${String(SHAPE_POINTS / 2)}>`;

const SHAPE_DISTANCE = /* wgsl */ `
fn shapePoint(points: ptr<function, ${SHAPE_ARRAY}>, index: u32) -> vec2f {
  let pair = (*points)[index / 2u];
  return select(pair.xy, pair.zw, (index & 1u) == 1u);
}

fn shapeDistance(shape: ${SHAPE_ARRAY}, count: u32, p: vec2f, scale: vec2f) -> f32 {
  var points = shape;
  let first = shapePoint(&points, 0u) * scale;
  var nearest = dot(p - first, p - first);
  var parity = 1.0;
  var previous = shapePoint(&points, count - 1u) * scale;
  for (var index = 0u; index < count; index += 1u) {
    let point = shapePoint(&points, index) * scale;
    let edge = previous - point;
    let toward = p - point;
    let along = clamp(dot(toward, edge) / max(dot(edge, edge), 1e-12), 0.0, 1.0);
    let gap = toward - edge * along;
    nearest = min(nearest, dot(gap, gap));
    let above = p.y >= point.y;
    let below = p.y < previous.y;
    let left = edge.x * toward.y > edge.y * toward.x;
    if ((above && below && left) || (!above && !below && !left)) {
      parity = -parity;
    }
    previous = point;
  }
  return parity * sqrt(nearest);
}`;

export const MAP_SHADER = /* wgsl */ `${FULL_FRAME}
${SHAPE_DISTANCE}

struct Map {
  back: mat3x3f,
  settings: vec4f,
  shape: ${SHAPE_ARRAY},
};
@group(0) @binding(0) var pictureSampler: sampler;
@group(0) @binding(1) var picture: texture_2d<f32>;
@group(0) @binding(2) var other: texture_2d<f32>;
@group(1) @binding(0) var<uniform> map: Map;

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let point = map.back * vec3f(frame.uv, 1);
  if (point.z <= 0) {
    discard;
  }
  let uv = point.xy / point.z;
  if (any(uv < vec2f(0)) || any(uv > vec2f(1))) {
    discard;
  }
  let count = u32(map.settings.y);
  if (count > 0u && shapeDistance(map.shape, count, uv, vec2f(1)) > 0) {
    discard;
  }
  let mixed = mix(
    textureSampleLevel(picture, pictureSampler, uv, 0),
    textureSampleLevel(other, pictureSampler, uv, 0),
    map.settings.z,
  );
  return mixed * map.settings.x;
}`;

export const MESH_SHADER = /* wgsl */ `
${SHAPE_DISTANCE}

struct Mesh {
  forward: mat3x3f,
  settings: vec4f,
  points: array<vec4f, 81>,
  shape: ${SHAPE_ARRAY},
  mixing: vec4f,
};
@group(0) @binding(0) var pictureSampler: sampler;
@group(0) @binding(1) var picture: texture_2d<f32>;
@group(0) @binding(2) var other: texture_2d<f32>;
@group(1) @binding(0) var<uniform> mesh: Mesh;

struct Placed {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
  @location(1) square: vec2f,
};

@vertex fn vertex(@builtin(vertex_index) index: u32) -> Placed {
  let columns = u32(mesh.settings.y);
  let rows = u32(mesh.settings.z);
  let cell = index / 6u;
  var steps = array<vec2u, 6>(
    ${CELL_TRIANGLES.map(([x, y]) => `vec2u(${String(x)}, ${String(y)})`).join(', ')},
  );
  let at = vec2u(cell % columns, cell / columns) + steps[index % 6u];
  let point = mesh.points[at.y * (columns + 1u) + at.x].xy;
  let placed = mesh.forward * vec3f(point, 1);
  var out: Placed;
  out.position = vec4f(placed.x * 2 - placed.z, placed.z - placed.y * 2, 0, placed.z);
  out.uv = vec2f(at) / vec2f(f32(columns), f32(rows));
  out.square = point;
  return out;
}

@fragment fn fragment(placed: Placed) -> @location(0) vec4f {
  let count = u32(mesh.settings.w);
  if (count > 0u && shapeDistance(mesh.shape, count, placed.square, vec2f(1)) > 0) {
    discard;
  }
  let mixed = mix(
    textureSampleLevel(picture, pictureSampler, placed.uv, 0),
    textureSampleLevel(other, pictureSampler, placed.uv, 0),
    mesh.mixing.x,
  );
  return mixed * mesh.settings.x;
}`;

export const OUTPUT_MASK_SHADER = /* wgsl */ `${FULL_FRAME}
${SHAPE_DISTANCE}

struct OutputMask {
  settings: vec4f,
  size: vec4f,
  points: ${SHAPE_ARRAY},
};
@group(0) @binding(0) var<uniform> mask: OutputMask;

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let size = mask.size.xy;
  let distance = shapeDistance(mask.points, u32(mask.settings.x), frame.uv * size, size);
  let band = max(mask.settings.y * 0.5, 0.5);
  var hidden = 1 - smoothstep(-band, band, distance);
  if (mask.settings.z > 0.5) {
    hidden = 1 - hidden;
  }
  return vec4f(0, 0, 0, hidden);
}`;

export const EDGE_BLEND_SHADER = /* wgsl */ `${FULL_FRAME}

struct EdgeBlend {
  widths: vec4f,
  powers: vec4f,
  screen: vec4f,
  size: vec4f,
};
@group(0) @binding(0) var<uniform> blend: EdgeBlend;

fn edgeLight(distance: f32, width: f32, power: f32) -> f32 {
  if (width <= 0) {
    return 1;
  }
  let t = clamp(distance / width, 0, 1);
  let bent = 0.5 * pow(2 * min(t, 1 - t), power);
  return select(1 - bent, bent, t < 0.5);
}

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let size = blend.size.xy;
  let at = frame.uv * size;
  let light = edgeLight(at.x, blend.widths.x, blend.powers.x)
    * edgeLight(size.x - at.x, blend.widths.y, blend.powers.y)
    * edgeLight(at.y, blend.widths.z, blend.powers.z)
    * edgeLight(size.y - at.y, blend.widths.w, blend.powers.w);
  return vec4f(0, 0, 0, 1 - pow(light, 2.2 / blend.screen.x));
}`;

export const HISTORY_SHADER = /* wgsl */ `${FULL_FRAME}

const FEEDBACK = ${String(MODE.feedback)};
const TRAILS = ${String(MODE.trails)};
const HOLD = ${String(MODE.hold)};
const MOSH = ${String(MODE.mosh)};

const NORMAL = ${String(HISTORY_BLENDS.indexOf('normal'))};
const ADD = ${String(HISTORY_BLENDS.indexOf('add'))};
const SCREEN = ${String(HISTORY_BLENDS.indexOf('screen'))};
const LIGHTEN = ${String(HISTORY_BLENDS.indexOf('lighten'))};

struct History {
  mode: f32,
  amount: f32,
  keep: f32,
  hold: f32,
  scale: f32,
  angle_radians: f32,
  shift: vec2f,
  blend: f32,
  aspect: f32,
};
@group(0) @binding(0) var historySampler: sampler;
@group(0) @binding(1) var current: texture_2d<f32>;
@group(0) @binding(2) var past: texture_2d<f32>;
@group(1) @binding(0) var<uniform> history: History;

fn moved(uv: vec2f) -> vec4f {
  let square = vec2f(history.aspect, 1);
  let c = cos(history.angle_radians);
  let s = sin(history.angle_radians);
  let p = (uv - vec2f(0.5)) * square;
  let turned = vec2f(c * p.x + s * p.y, -s * p.x + c * p.y) / history.scale;
  let at = turned / square + vec2f(0.5) - history.shift;
  let color = textureSampleLevel(past, historySampler, at, 0);
  let inside = all(at >= vec2f(0)) && all(at <= vec2f(1));
  return select(vec4f(0), color, inside);
}

fn blended(base: vec4f, top: vec4f) -> vec4f {
  let blend = i32(history.blend + 0.5);
  if (blend == NORMAL) { return top + base * (1 - top.a); }
  if (blend == ADD) { return base + top; }
  if (blend == SCREEN) { return base + top - base * top; }
  return max(base, top);
}

fn brightness(color: vec4f) -> f32 {
  return dot(color.rgb, vec3f(0.2126, 0.7152, 0.0722));
}

fn moshed(position: vec2f, input: vec4f) -> vec4f {
  let size = vec2f(textureDimensions(current));
  let last = vec2i(size) - 1;
  let block_share_of_height = history.scale;
  let storing = history.hold > 0.5;
  let block = max(block_share_of_height * size.y, 1);
  let middle = clamp(vec2i((floor(position / block) + 0.5) * block), vec2i(0), last);
  let reach = max(i32(block * 0.5), 1);
  let right = brightness(textureLoad(current, min(middle + vec2i(reach, 0), last), 0));
  let left = brightness(textureLoad(current, max(middle - vec2i(reach, 0), vec2i(0)), 0));
  let below = brightness(textureLoad(current, min(middle + vec2i(0, reach), last), 0));
  let above = brightness(textureLoad(current, max(middle - vec2i(0, reach), vec2i(0)), 0));
  let slope = vec2f(right - left, below - above) / f32(2 * reach);
  let change = brightness(textureLoad(current, middle, 0)) - textureLoad(past, middle, 0).a;
  var moved_pixels = -change * slope / (dot(slope, slope) + 0.0001);
  let most = max(block * 2, 16);
  let far = length(moved_pixels);
  if (far > most) { moved_pixels *= most / far; }
  let source = (position - moved_pixels * history.amount) / size;
  let kept = textureSampleLevel(past, historySampler, source, 0).rgb;
  let rgb = mix(input.rgb, kept, history.keep);
  if (storing) { return vec4f(rgb, brightness(input)); }
  return vec4f(rgb, clamp(max(input.a, max(rgb.r, max(rgb.g, rgb.b))), 0, 1));
}

fn bounded(color: vec4f) -> vec4f {
  let finite = select(color, vec4f(0), color != color);
  return clamp(finite, vec4f(0), vec4f(64, 64, 64, 1));
}

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let pixel = vec2i(frame.position.xy);
  let input = textureLoad(current, pixel, 0);
  let mode = i32(history.mode + 0.5);
  if (mode == MOSH) {
    return bounded(moshed(frame.position.xy, input));
  }
  if (mode == HOLD) {
    return mix(input, textureLoad(past, pixel, 0), history.hold);
  }
  let fed = moved(frame.uv) * history.keep;
  if (mode == FEEDBACK) {
    return bounded(blended(input, fed * history.amount));
  }
  return bounded(blended(fed, input));
}`;

export const WINDOW_SHADER = /* wgsl */ `${FULL_FRAME}

struct Kept {
  reads: vec4f,
};
@group(0) @binding(0) var keptSampler: sampler;
@group(0) @binding(1) var current: texture_2d<f32>;
@group(0) @binding(2) var firstA: texture_2d<f32>;
@group(0) @binding(3) var firstB: texture_2d<f32>;
@group(0) @binding(4) var secondA: texture_2d<f32>;
@group(0) @binding(5) var secondB: texture_2d<f32>;
@group(1) @binding(0) var<uniform> kept: Kept;

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let input = textureLoad(current, vec2i(frame.position.xy), 0);
  let uv = frame.uv;
  let first = mix(
    textureSampleLevel(firstA, keptSampler, uv, 0),
    textureSampleLevel(firstB, keptSampler, uv, 0),
    kept.reads.x,
  );
  let second = mix(
    textureSampleLevel(secondA, keptSampler, uv, 0),
    textureSampleLevel(secondB, keptSampler, uv, 0),
    kept.reads.y,
  );
  return select(mix(first, second, kept.reads.z), input, kept.reads.w > 0.5);
}`;

export const WINDOW_STORE_SHADER = /* wgsl */ `${FULL_FRAME}

@group(0) @binding(0) var keptSampler: sampler;
@group(0) @binding(1) var current: texture_2d<f32>;

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  return textureSampleLevel(current, keptSampler, frame.uv, 0);
}`;

export const MASK_BLUR_SHADER = /* wgsl */ `${FULL_FRAME}

@group(0) @binding(0) var maskSampler: sampler;
@group(0) @binding(1) var source: texture_2d<f32>;
@group(1) @binding(0) var<uniform> blur: vec4f;

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  var sum = 0.0;
  var total = 0.0;
  for (var tap = -8; tap <= 8; tap++) {
    let weight = exp(-f32(tap * tap) / 32.0);
    sum += textureSampleLevel(source, maskSampler, frame.uv + blur.xy * f32(tap), 0).r * weight;
    total += weight;
  }
  return vec4f(sum / total, 0, 0, 1);
}`;

export const MASK_REMEMBER_SHADER = /* wgsl */ `${FULL_FRAME}

@group(0) @binding(0) var picture: texture_2d<f32>;
@group(0) @binding(1) var mask: texture_2d<f32>;
@group(1) @binding(0) var<uniform> keep: vec4f;

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let at = vec2i(frame.position.xy);
  return vec4f(textureLoad(picture, at, 0).rgb, textureLoad(mask, at, 0).r * keep.x);
}`;

export const MASK_COMBINE_SHADER = /* wgsl */ `${FULL_FRAME}

@group(0) @binding(0) var maskSampler: sampler;
@group(0) @binding(1) var mask: texture_2d<f32>;
@group(0) @binding(2) var soFar: texture_2d<f32>;
@group(1) @binding(0) var<uniform> levels: vec4f;

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let drawn = textureSampleLevel(mask, maskSampler, frame.uv, 0).r;
  let kept = mix(drawn, 1 - drawn, levels.x);
  let read = textureLoad(soFar, vec2i(frame.position.xy), 0).r;
  let before = select(read, 1.0, levels.w > 0.5);
  var after = min(before, kept);
  if (levels.z < 0.5) {
    after = max(before, kept);
  } else if (levels.z < 1.5) {
    after = min(before, 1 - kept);
  } else if (levels.z > 2.5) {
    after = abs(before - kept);
  }
  return vec4f(mix(before, after, levels.y), 0, 0, 1);
}`;

const MASK_AMOUNT = /* wgsl */ `
@group(0) @binding(0) var maskSampler: sampler;
@group(0) @binding(1) var mask: texture_2d<f32>;
@group(1) @binding(0) var<uniform> levels: vec4f;

fn amount(uv: vec2f) -> f32 {
  let drawn = textureSampleLevel(mask, maskSampler, uv, 0).r;
  let kept = mix(drawn, 1 - drawn, levels.x);
  return mix(1, kept, levels.y);
}`;

export const MASK_MIX_SHADER = /* wgsl */ `${FULL_FRAME}
${MASK_AMOUNT}
@group(0) @binding(2) var before: texture_2d<f32>;
@group(0) @binding(3) var after: texture_2d<f32>;

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let at = vec2i(frame.position.xy);
  return mix(textureLoad(before, at, 0), textureLoad(after, at, 0), amount(frame.uv));
}`;

export const MASK_CUT_SHADER = /* wgsl */ `${FULL_FRAME}
${MASK_AMOUNT}
@group(0) @binding(2) var layer: texture_2d<f32>;

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  return textureLoad(layer, vec2i(frame.position.xy), 0) * amount(frame.uv);
}`;

export const MASK_VIEW_SHADER = /* wgsl */ `${FULL_FRAME}
${MASK_AMOUNT}

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  return vec4f(vec3f(pow(amount(frame.uv), 2.2)), 1);
}`;

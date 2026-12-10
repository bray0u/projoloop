import {
  ENGINE_SETTINGS,
  FIELD_LEVELS,
  FIELD_SIDE,
  FLOCK_MOST,
  MOTIONS,
  POOL,
  SHAPES,
} from '../effects/emitter';
import { shaderName } from '../effects/format';
import { FULL_FRAME } from './shaders';

const SETTINGS = /* wgsl */ `
struct Settings {
${ENGINE_SETTINGS.map((setting) => `  ${shaderName(setting.key)}: f32,`).join('\n')}
};`;

const TICK = /* wgsl */ `
struct Tick {
  seconds: f32,
  time: f32,
  aspect: f32,
  frame: f32,
  first: f32,
  count: f32,
  prewarm: f32,
  pool: f32,
  masked: f32,
  invert: f32,
  strength: f32,
  sprite: f32,
};`;

const PARTICLE = /* wgsl */ `
struct Particle {
  position_heights: vec2f,
  speed_heights_per_second: vec2f,
  age: f32,
  life: f32,
  seed: f32,
  size: f32,
  color: vec4f,
  aim: vec2f,
  left_frame: f32,
  spare: f32,
};

fn alive(p: Particle) -> bool {
  return p.life > 0 && p.age < p.life;
}`;

const DEPTH = /* wgsl */ `
fn depth_center() -> vec2f {
  return vec2f(settings.center_x * tick.aspect, settings.center_y);
}

fn depth_of(position: vec2f) -> f32 {
  let center = depth_center();
  let far = max(center, vec2f(tick.aspect, 1) - center);
  return clamp(length(position - center) / max(length(far), 1e-5), 0, 1);
}

fn growth(position: vec2f) -> f32 {
  return mix(1.0, 0.25 + 2.75 * depth_of(position), settings.depth);
}`;

const HUES = /* wgsl */ `
fn pure(hue: f32) -> vec3f {
  let c = clamp(abs(fract(hue + vec3f(0, 2.0 / 3.0, 1.0 / 3.0)) * 6 - 3) - 1, vec3f(0), vec3f(1));
  return pow(c, vec3f(2.2));
}`;

const SIDE = `${String(FIELD_SIDE)}u`;
const LEVELS = `${String(FIELD_LEVELS)}u`;

const CELLS = /* wgsl */ `
const SIDE = ${SIDE};
const LEVELS = ${LEVELS};

fn level_start(level: u32) -> u32 {
  return ((1u << (2u * LEVELS)) - (1u << (2u * (LEVELS - level)))) / 3u;
}`;

export const EMIT_FIELD_SHADER = /* wgsl */ `${FULL_FRAME}
${SETTINGS}
${TICK}
@group(0) @binding(0) var pictureSampler: sampler;
@group(0) @binding(1) var picture: texture_2d<f32>;
@group(0) @binding(2) var mask: texture_2d<f32>;
@group(0) @binding(3) var past: texture_2d<f32>;
@group(1) @binding(0) var<uniform> settings: Settings;
@group(1) @binding(1) var<uniform> tick: Tick;

const MOVED_FADE_PER_SECOND = 6.0;

fn screen_luma(uv: vec2f) -> f32 {
  let c = textureSampleLevel(picture, pictureSampler, uv, 0).rgb;
  return dot(pow(clamp(c, vec3f(0), vec3f(1)), vec3f(1 / 2.2)), vec3f(0.2126, 0.7152, 0.0722));
}

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let uv = frame.uv;
  let texel = 1 / f32(${SIDE});
  let luma = screen_luma(uv);
  let across = screen_luma(uv + vec2f(texel, 0)) - screen_luma(uv - vec2f(texel, 0));
  let down = screen_luma(uv + vec2f(0, texel)) - screen_luma(uv - vec2f(0, texel));
  let edge = smoothstep(0.02, 0.25, length(vec2f(across, down)));
  let place = i32(settings.born + 0.5);
  var weight = clamp(textureSampleLevel(picture, pictureSampler, uv, 0).a, 0, 1);
  if (place == 1) {
    weight = luma * luma;
  } else if (place == 2) {
    weight = edge;
  }
  if (tick.masked > 0.5) {
    let drawn = textureSampleLevel(mask, pictureSampler, uv, 0).r;
    let kept = mix(drawn, 1 - drawn, tick.invert);
    weight *= mix(1, kept, tick.strength);
  }
  let before = textureLoad(past, vec2i(frame.position.xy), 0);
  let moved = max(
    smoothstep(0.03, 0.2, abs(luma - before.g)),
    before.b * exp(-MOVED_FADE_PER_SECOND * tick.seconds),
  );
  return vec4f(weight, luma, moved, 1);
}`;

export const EMIT_GATHER_SHADER = /* wgsl */ `${CELLS}
@group(0) @binding(0) var field: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> cells: array<vec4f>;

@compute @workgroup_size(8, 8) fn gather(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= vec2u(SIDE))) {
    return;
  }
  let f = textureLoad(field, vec2i(id.xy), 0);
  let uv = (vec2f(id.xy) + 0.5) / f32(SIDE);
  let cell = id.x + id.y * SIDE;
  cells[cell * 2] = vec4f(f.r, f.r * uv, 0);
  cells[cell * 2 + 1] = vec4f(f.b, f.b * uv, 0);
}`;

export const EMIT_REDUCE_SHADER = /* wgsl */ `${CELLS}
@group(0) @binding(0) var<storage, read_write> cells: array<vec4f>;
@group(0) @binding(1) var<uniform> level: vec4u;

@compute @workgroup_size(8, 8) fn reduce(@builtin(global_invocation_id) id: vec3u) {
  let wide = SIDE >> level.x;
  let side = wide / 2u;
  if (any(id.xy >= vec2u(side))) {
    return;
  }
  let start = level_start(level.x) + id.x * 2u + id.y * 2u * wide;
  let sum = level_start(level.x + 1u) + id.x + id.y * side;
  for (var part = 0u; part < 2u; part++) {
    cells[sum * 2u + part] = cells[start * 2u + part] + cells[(start + 1u) * 2u + part]
      + cells[(start + wide) * 2u + part] + cells[(start + wide + 1u) * 2u + part];
  }
}`;

export const REDUCE_UNIFORM_WORDS = 4;

const DEATHS = /* wgsl */ `
struct Death {
  position_heights: vec2f,
  size: f32,
  spare: f32,
  color: vec4f,
};

struct Deaths {
  count: atomic<u32>,
  cursor: u32,
  spare: vec2u,
  list: array<Death>,
};`;

const MOVING = /* wgsl */ `const POOL = ${String(POOL)}u;
const TOP = ((1u << (2u * LEVELS)) - 4u) / 3u;
const CELLS_BIRTH = 0u;
const CELLS_MOVED = 1u;
const FIELD_LUMA = 1;
const FIELD_MOVED = 2;

struct Launch {
  speed: vec2f,
  aim: vec2f,
};

var<private> rnd: vec4u;

fn seed_random(index: u32, frame: u32) {
  rnd = (vec4u(1757325859u, 2947058881u, 89742002u, 1546113459u) * vec4u(index))
    ^ vec4u(frame, frame * 7919u + 1u, frame * 104729u + 2u, frame * 1299709u + 3u);
}

fn random() -> f32 {
  rnd = (rnd * vec4u(567242861u, 658659763u, 74953335u, 71672902u)) ^ (rnd.yzwx >> vec4u(4u));
  return min(f32(rnd.x ^ rnd.y) / 4294967295.0, 0.99999994);
}

fn hash(p: vec2f) -> f32 {
  return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453);
}

fn noise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3 - 2 * f);
  return mix(
    mix(hash(i), hash(i + vec2f(1, 0)), u.x),
    mix(hash(i + vec2f(0, 1)), hash(i + vec2f(1, 1)), u.x),
    u.y,
  );
}

fn potential(p: vec2f) -> f32 {
  let t = tick.time * 0.3;
  return noise(p + vec2f(t, 0)) + 0.5 * noise(p * 2.1 - vec2f(0, t * 1.3));
}

fn curl(position: vec2f) -> vec2f {
  let p = position * 3;
  let e = 0.01;
  let dx = potential(p + vec2f(e, 0)) - potential(p - vec2f(e, 0));
  let dy = potential(p + vec2f(0, e)) - potential(p - vec2f(0, e));
  return vec2f(dy, -dx) / (2 * e);
}

fn to_uv(position: vec2f) -> vec2f {
  return position / vec2f(tick.aspect, 1);
}

fn slope(position: vec2f, channel: i32) -> vec2f {
  let uv = to_uv(position);
  let t = 1 / f32(SIDE);
  let x0 = textureSampleLevel(field, pictureSampler, uv - vec2f(t, 0), 0);
  let x1 = textureSampleLevel(field, pictureSampler, uv + vec2f(t, 0), 0);
  let y0 = textureSampleLevel(field, pictureSampler, uv - vec2f(0, t), 0);
  let y1 = textureSampleLevel(field, pictureSampler, uv + vec2f(0, t), 0);
  if (channel == FIELD_MOVED) {
    return vec2f(x1.b - x0.b, y1.b - y0.b);
  }
  return vec2f(x1.g - x0.g, y1.g - y0.g);
}

fn direction(angle: f32) -> vec2f {
  return vec2f(cos(angle), -sin(angle));
}

fn turned(v: vec2f, angle: f32) -> vec2f {
  let c = cos(angle);
  let s = sin(angle);
  return vec2f(v.x * c - v.y * s, v.x * s + v.y * c);
}

fn spread(aim: vec2f) -> vec2f {
  return turned(aim, (random() * 2 - 1) * settings.spread);
}

fn varied() -> f32 {
  return max(1 + settings.variation * (random() * 2 - 1), 0.1);
}

fn safe(v: vec2f, otherwise: vec2f) -> vec2f {
  let length_of = length(v);
  return select(otherwise, v / length_of, length_of > 1e-5);
}

fn around() -> vec2f {
  return direction(random() * 6.2831853);
}

fn centroid_heights(part: u32, otherwise: vec2f) -> vec2f {
  let top = cells[TOP * 2u + part];
  if (top.x <= 1e-5) {
    return otherwise;
  }
  return top.yz / top.x * vec2f(tick.aspect, 1);
}

fn birth_place() -> vec2f {
  var cell = vec2u(0);
  for (var level = LEVELS - 1u; level > 0u; level--) {
    let below = level - 1u;
    let wide = SIDE >> below;
    let start = level_start(below) + cell.x * 2u + cell.y * 2u * wide;
    let a = cells[start * 2u].x;
    let b = cells[(start + 1u) * 2u].x;
    let c = cells[(start + wide) * 2u].x;
    let d = cells[(start + wide + 1u) * 2u].x;
    let pick = random() * (a + b + c + d);
    var child = vec2u(1, 1);
    if (pick < a) {
      child = vec2u(0, 0);
    } else if (pick < a + b) {
      child = vec2u(1, 0);
    } else if (pick < a + b + c) {
      child = vec2u(0, 1);
    }
    cell = cell * 2u + child;
  }
  return (vec2f(cell) + vec2f(random(), random())) / f32(SIDE);
}

fn motion() -> i32 {
  return i32(settings.motion + 0.5);
}

fn followed_heights() -> vec2f {
  let point = vec2f(settings.target_x * tick.aspect, settings.target_y);
  if (settings.follow > 0.5) {
    return centroid_heights(CELLS_MOVED, point);
  }
  return point;
}

fn outward(position: vec2f, otherwise: vec2f) -> vec2f {
  return safe(position - depth_center(), otherwise);
}

fn launch(position: vec2f, fast: f32) -> Launch {
  var aim = around();
  var speed = aim * fast;
  switch motion() {
    case 1: {
      aim = safe(position - centroid_heights(CELLS_BIRTH, vec2f(tick.aspect * 0.5, 0.5)), aim);
      speed = spread(aim) * fast;
    }
    case 2, 3, 5: {
      let up = select(vec2f(0, -1), vec2f(0, 1), motion() == 3);
      aim = select(up, direction(settings.angle), motion() == 5);
      speed = spread(aim) * fast;
    }
    case 4, 6: {
      speed = aim * fast * 0.3;
    }
    case 7: {
      let s = slope(position, FIELD_LUMA);
      aim = safe(vec2f(-s.y, s.x), aim) * select(1.0, -1.0, random() < 0.5);
      speed = aim * fast;
    }
    case 8: {
      aim = safe(-slope(position, FIELD_LUMA), aim);
      speed = spread(aim) * fast;
    }
    case 9: {
      speed = aim * fast * 0.1;
    }
    case 10: {
      aim = outward(position, aim);
      speed = spread(aim) * fast * growth(position);
    }
    default: {}
  }
  return Launch(speed, aim);
}

fn born(index: u32) -> bool {
  let ring = u32(tick.pool);
  if (index >= ring) {
    return false;
  }
  let after = (index + ring - u32(tick.first)) % ring;
  return f32(after) < tick.count;
}

fn walled(position: vec2f) -> bool {
  let shade = textureSampleLevel(field, pictureSampler, to_uv(position), 0).g;
  let bright = (shade > settings.threshold);
  let dark = (shade < settings.threshold);
  return select(dark, bright, settings.collide < 1.5);
}

fn crosses(here: vec2f, ahead: vec2f) -> bool {
  return settings.collide > 0.5 && !walled(here) && walled(ahead);
}

fn bounced(at: vec2f, v: vec2f) -> vec2f {
  let s = slope(at, FIELD_LUMA);
  let out = safe(select(s, -s, settings.collide < 1.5), -safe(v, vec2f(0, 1)));
  let off = select(-v, reflect(v, out), dot(v, out) < 0);
  return off * settings.bounce;
}

fn advance(p: ptr<function, Particle>, seconds: f32, piece: bool) {
  var v = (*p).speed_heights_per_second;
  let fast = settings.speed_heights_per_second * (*p).seed;
  let flow = curl((*p).position_heights);
  switch select(motion(), -1, piece) {
    case 4: {
      v = mix(v, flow * fast, 1 - exp(-2 * seconds));
    }
    case 6: {
      let toward = followed_heights() - (*p).position_heights;
      let away = length(toward);
      let aim = safe(toward, vec2f(0));
      v += aim * settings.pull * min(away * 3, 1) * seconds;
      v += vec2f(-aim.y, aim.x) * settings.spin * 0.3 * seconds;
      let top = fast * 3 + 0.5;
      v *= min(1, top / max(length(v), 1e-5));
    }
    case 7: {
      let s = slope((*p).position_heights, FIELD_LUMA);
      var along = safe(vec2f(-s.y, s.x), (*p).aim);
      along *= select(1.0, -1.0, dot(along, v) < 0);
      v = mix(v, along * fast, 1 - exp(-6 * seconds));
    }
    case 9: {
      v -= slope((*p).position_heights, FIELD_MOVED) * fast * 40 * seconds;
    }
    case 10: {
      v = safe(v, outward((*p).position_heights, (*p).aim)) * fast * growth((*p).position_heights);
    }
    default: {}
  }
  v += flow * settings.turbulence * seconds;
  v += direction(settings.gravity_angle) * settings.gravity_heights_per_second_squared * seconds;
  v *= exp(-settings.drag * seconds);
  let ahead = (*p).position_heights + v * seconds;
  let hit = crosses((*p).position_heights, ahead);
  if (hit) {
    v = bounced(ahead, v);
  }
  var at = select(ahead, (*p).position_heights, hit);
  let wide = tick.aspect;
  let edge = i32(settings.edge + 0.5);
  if (edge == 1) {
    if (at.x < 0) { at.x = -at.x; v.x = abs(v.x); }
    if (at.x > wide) { at.x = 2 * wide - at.x; v.x = -abs(v.x); }
    if (at.y < 0) { at.y = -at.y; v.y = abs(v.y); }
    if (at.y > 1) { at.y = 2 - at.y; v.y = -abs(v.y); }
  } else if (edge == 2) {
    at = vec2f(at.x - wide * floor(at.x / wide), fract(at.y));
  } else {
    let margin = 0.1;
    if (at.x < -margin || at.x > wide + margin || at.y < -margin || at.y > 1 + margin) {
      (*p).age = (*p).life;
      (*p).left_frame = 1;
    }
  }
  (*p).position_heights = at;
  (*p).speed_heights_per_second = v;
  (*p).age += seconds;
}
`;

const FLOCKING = /* wgsl */ `const FLOCK = ${String(FLOCK_MOST)}u;
const FLOCK_MOTION = ${String(MOTIONS.findIndex(({ value }) => value === 'flock'))};`;

export const EMIT_FLOCK_SHADER = /* wgsl */ `${SETTINGS}
${PARTICLE}
${FLOCKING}
@group(0) @binding(0) var<uniform> settings: Settings;
@group(0) @binding(1) var<storage, read> particles: array<Particle>;
@group(0) @binding(2) var<storage, read_write> steer: array<vec4f>;

var<workgroup> tile: array<vec4f, 64>;

@compute @workgroup_size(64) fn flock(
  @builtin(global_invocation_id) id: vec3u,
  @builtin(local_invocation_index) local: u32,
) {
  if (i32(settings.motion + 0.5) != FLOCK_MOTION) {
    return;
  }
  let index = id.x;
  let p = particles[index];
  let reach = settings.reach_heights * settings.reach_heights;
  let half = settings.reach_heights * 0.5;
  var away = vec2f(0);
  var heading = vec2f(0);
  var middle = vec2f(0);
  var count = 0.0;
  for (var start = 0u; start < FLOCK; start += 64u) {
    let q = particles[start + local];
    tile[local] = select(vec4f(1e6, 1e6, 0, 0), vec4f(q.position_heights, q.speed_heights_per_second), alive(q));
    workgroupBarrier();
    for (var k = 0u; k < 64u; k++) {
      let t = tile[k];
      let d = t.xy - p.position_heights;
      let far = dot(d, d);
      let seen = (far < reach);
      if (!seen || start + k == index) {
        continue;
      }
      count += 1;
      heading += t.zw;
      middle += t.xy;
      let gap = sqrt(far);
      let close = (gap < half);
      if (close && gap > 1e-6) {
        away -= d / gap * (1 - gap / half);
      }
    }
    workgroupBarrier();
  }
  steer[index * 2u] = vec4f(away, heading);
  steer[index * 2u + 1u] = vec4f(middle, count, 0);
}`;

export const EMIT_SIMULATE_SHADER = /* wgsl */ `${CELLS}
${SETTINGS}
${TICK}
${PARTICLE}
${HUES}
${DEPTH}
${DEATHS}
@group(0) @binding(0) var<uniform> settings: Settings;
@group(0) @binding(1) var<uniform> tick: Tick;
@group(0) @binding(2) var<storage, read_write> particles: array<Particle>;
@group(0) @binding(3) var<storage, read> cells: array<vec4f>;
@group(0) @binding(4) var field: texture_2d<f32>;
@group(0) @binding(5) var picture: texture_2d<f32>;
@group(0) @binding(6) var pictureSampler: sampler;
@group(0) @binding(7) var<storage, read_write> deaths: Deaths;
@group(0) @binding(8) var<storage, read> steer: array<vec4f>;
${MOVING}
${FLOCKING}

fn flocked(p: Particle, index: u32) -> vec2f {
  let near = steer[index * 2u];
  let mid = steer[index * 2u + 1u];
  let fast = settings.speed_heights_per_second * p.seed;
  var v = p.speed_heights_per_second;
  if (mid.z > 0.5) {
    let center = mid.xy / mid.z;
    let heading = near.zw / mid.z;
    let apart = near.xy / mid.z;
    var turn = apart * settings.keep_apart * fast * 4;
    turn += (heading - v) * settings.align * 2;
    turn += (center - p.position_heights) / settings.reach_heights * settings.together * fast * 2;
    v += turn * tick.seconds;
  }
  return safe(v, p.aim) * fast;
}

fn birth_color(uv: vec2f) -> vec3f {
  if (settings.color > 0.5) {
    return mix(vec3f(1), pure(settings.hue), settings.saturation);
  }
  let c = textureSampleLevel(picture, pictureSampler, uv, 0);
  return c.rgb / max(c.a, 1e-4);
}

fn died(p: Particle) {
  let at = atomicAdd(&deaths.count, 1u);
  if (at >= arrayLength(&deaths.list)) {
    return;
  }
  let color = mix(p.color.rgb, pure(settings.end_hue), settings.color_change);
  deaths.list[at] = Death(p.position_heights, p.size * settings.end_size, 0.0, vec4f(color, 1));
}

fn birth(p: ptr<function, Particle>) {
  let uv = birth_place();
  let position = uv * vec2f(tick.aspect, 1);
  let pace = varied();
  let started = launch(position, settings.speed_heights_per_second * pace);
  (*p).position_heights = position;
  (*p).speed_heights_per_second = started.speed;
  (*p).aim = started.aim;
  (*p).seed = pace;
  (*p).size = varied();
  (*p).life = settings.life * varied();
  (*p).age = 0;
  (*p).color = vec4f(birth_color(uv), 1);
  (*p).left_frame = 0;
  (*p).spare = 0;
  if (tick.prewarm > 0.5) {
    let ago = random() * (*p).life;
    for (var i = 0; i < 8; i++) {
      if (!alive(*p)) {
        break;
      }
      advance(p, ago / 8, false);
    }
  }
}

fn has_birth_places() -> bool {
  return cells[TOP * 2u + CELLS_BIRTH].x > 1e-5;
}

@compute @workgroup_size(64) fn simulate(@builtin(global_invocation_id) id: vec3u) {
  let index = id.x;
  if (index >= POOL) {
    return;
  }
  seed_random(index, u32(tick.frame));
  var p = particles[index];
  if (born(index)) {
    if (has_birth_places()) {
      birth(&p);
    } else {
      p.life = 0;
    }
  } else if (alive(p)) {
    if (motion() == FLOCK_MOTION && index < FLOCK) {
      p.speed_heights_per_second = flocked(p, index);
    }
    advance(&p, tick.seconds, false);
    if (!alive(p) && p.left_frame < 0.5 && settings.end > 0.5) {
      died(p);
    }
  }
  particles[index] = p;
}`;

export const EMIT_PIECES_SHADER = /* wgsl */ `${CELLS}
${SETTINGS}
${TICK}
${PARTICLE}
${HUES}
${DEPTH}
${DEATHS}
@group(0) @binding(0) var<uniform> settings: Settings;
@group(0) @binding(1) var<uniform> tick: Tick;
@group(0) @binding(2) var<storage, read_write> shards: array<Particle>;
@group(0) @binding(3) var<storage, read> cells: array<vec4f>;
@group(0) @binding(4) var field: texture_2d<f32>;
@group(0) @binding(5) var pictureSampler: sampler;
@group(0) @binding(6) var<storage, read_write> deaths: Deaths;
${MOVING}

fn each_death() -> u32 {
  return max(u32(settings.pieces + 0.5), 1u);
}

fn new_pieces() -> u32 {
  let dead = min(atomicLoad(&deaths.count), arrayLength(&deaths.list));
  return min(dead * each_death(), POOL);
}

fn shard(q: ptr<function, Particle>, death: Death) {
  let aim = around();
  (*q).position_heights = death.position_heights;
  (*q).speed_heights_per_second = aim * settings.pieces_speed_heights_per_second * varied();
  (*q).aim = aim;
  (*q).seed = varied();
  (*q).size = death.size * settings.pieces_size;
  (*q).life = settings.pieces_life * varied();
  (*q).age = 0;
  (*q).color = death.color;
  (*q).left_frame = 0;
  (*q).spare = 0;
}

@compute @workgroup_size(64) fn scatter(@builtin(global_invocation_id) id: vec3u) {
  let index = id.x;
  if (index >= POOL) {
    return;
  }
  seed_random(index + POOL, u32(tick.frame));
  var q = shards[index];
  let after = (index + POOL - deaths.cursor % POOL) % POOL;
  if (after < new_pieces()) {
    shard(&q, deaths.list[after / each_death()]);
  } else if (alive(q)) {
    advance(&q, tick.seconds, true);
  }
  shards[index] = q;
}`;

export const EMIT_SETTLE_SHADER = /* wgsl */ `${SETTINGS}
${DEATHS}
@group(0) @binding(0) var<uniform> settings: Settings;
@group(0) @binding(1) var<storage, read_write> deaths: Deaths;

const POOL = ${String(POOL)}u;

@compute @workgroup_size(1) fn settle() {
  let dead = min(atomicLoad(&deaths.count), arrayLength(&deaths.list));
  let pieces = min(dead * max(u32(settings.pieces + 0.5), 1u), POOL);
  deaths.cursor = (deaths.cursor + pieces) % POOL;
  atomicStore(&deaths.count, 0u);
}`;

export const EMIT_COPY_SHADER = /* wgsl */ `${FULL_FRAME}
@group(0) @binding(0) var picture: texture_2d<f32>;

@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  return textureLoad(picture, vec2i(frame.position.xy), 0);
}`;

export const EMIT_DRAW_SHADER = /* wgsl */ `
${SETTINGS}
${TICK}
${PARTICLE}
${HUES}
${DEPTH}
@group(0) @binding(0) var<uniform> settings: Settings;
@group(0) @binding(1) var<uniform> tick: Tick;
@group(0) @binding(2) var<storage, read> particles: array<Particle>;
@group(1) @binding(0) var sprite: texture_2d<f32>;
@group(1) @binding(1) var sprite_sampler: sampler;

const LAYER_SHAPE = ${String(SHAPES.findIndex(({ value }) => value === 'layer'))};
const NOT_A_SPRITE = -1.0;

struct Drawn {
  @builtin(position) position: vec4f,
  @location(0) local_radii: vec2f,
  @location(1) color: vec4f,
  @location(2) @interpolate(flat) stretch: f32,
  @location(3) @interpolate(flat) sprite_color_change: f32,
};

fn is_sprite(drawn: Drawn) -> bool {
  return drawn.sprite_color_change >= 0;
}

fn sprited() -> bool {
  return i32(settings.shape + 0.5) == LAYER_SHAPE && tick.sprite > 0.5;
}

@vertex fn vertex(
  @builtin(vertex_index) corner: u32,
  @builtin(instance_index) index: u32,
) -> Drawn {
  var out: Drawn;
  let p = particles[index];
  if (!alive(p)) {
    out.position = vec4f(2, 2, 2, 1);
    return out;
  }
  let t = clamp(p.age / p.life, 0, 1);
  let deep = i32(settings.motion + 0.5) == 10;
  let grown = select(1.0, growth(p.position_heights), deep);
  let radius = settings.core_radius_heights * p.size * mix(1, settings.end_size, t) * grown;
  var corners = array<vec2f, 6>(
    vec2f(-1, -1), vec2f(1, -1), vec2f(-1, 1),
    vec2f(-1, 1), vec2f(1, -1), vec2f(1, 1),
  );
  let fast = length(p.speed_heights_per_second);
  let upright = sprited();
  let reach = select(1 + settings.glow_core_sizes, 1.0, upright);
  let along = select(vec2f(1, 0), p.speed_heights_per_second / fast, fast > 1e-5 && !upright);
  let streaked = min(1 + settings.streak * fast * 0.1 / max(radius, 1e-5), 40);
  let stretch = select(streaked, 1.0, upright);
  let q = corners[corner] * reach * vec2f(stretch, 1);
  let wide = select(1.0, tick.aspect, upright);
  let at = p.position_heights + (along * q.x * wide + vec2f(-along.y, along.x) * q.y) * radius;
  out.position = vec4f(at.x / tick.aspect * 2 - 1, 1 - at.y * 2, 0, 1);
  out.local_radii = q;
  out.stretch = stretch;
  let hue = mix(p.color.rgb, pure(settings.end_hue), settings.color_change * t);
  let near = select(1.0, mix(1.0, smoothstep(0.0, 0.15, depth_of(p.position_heights)), settings.depth), deep);
  let fade = smoothstep(0, 0.1, t) * (1 - smoothstep(0.6, 1, t)) * near;
  out.color = vec4f(hue, fade * settings.opacity);
  out.sprite_color_change = select(NOT_A_SPRITE, settings.color_change * t, upright);
  return out;
}

fn sprite_light(drawn: Drawn) -> vec4f {
  let uv = drawn.local_radii * 0.5 + 0.5;
  let seen = textureSampleLevel(sprite, sprite_sampler, uv, 0);
  let end = pure(settings.end_hue) * seen.a;
  let light = mix(seen.rgb, end, drawn.sprite_color_change) * settings.brightness;
  return vec4f(light, seen.a) * drawn.color.a;
}

fn core(q: vec2f, r: f32) -> f32 {
  switch i32(settings.shape + 0.5) {
    case 1: {
      let a = abs(q);
      let arms = max(
        exp(-a.y * 14) * max(1 - a.x, 0),
        exp(-a.x * 14) * max(1 - a.y, 0),
      );
      return max(arms, 1 - smoothstep(0.15, 0.3, r));
    }
    case 2: {
      return 1 - smoothstep(0.08, 0.2, abs(r - 0.75));
    }
    case 3: {
      return exp(-r * r * 2.5);
    }
    default: {
      return 1 - smoothstep(0.7, 1, r);
    }
  }
}

@fragment fn fragment(drawn: Drawn) -> @location(0) vec4f {
  if (is_sprite(drawn)) {
    return sprite_light(drawn);
  }
  let q = drawn.local_radii / vec2f(drawn.stretch, 1);
  let r = length(q);
  let body = core(q, r);
  let reach = max(settings.glow_core_sizes, 1e-3);
  let halo = select(0.0, 0.5 * exp(-r * r / (0.35 * reach * reach)), settings.glow_core_sizes > 0);
  let hot = clamp(settings.brightness - 1, 0, 1) * 0.8;
  let light = (mix(drawn.color.rgb, vec3f(1), hot) * body + drawn.color.rgb * halo)
    * settings.brightness;
  let cover = clamp(max(body, halo), 0, 1) * drawn.color.a;
  return vec4f(light * drawn.color.a, cover);
}`;

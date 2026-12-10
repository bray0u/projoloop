export const BLEND_FUNCTIONS = /* wgsl */ `fn straight(color: vec4f) -> vec3f {
  return select(vec3f(0), color.rgb / color.a, color.a > 0);
}

fn hardLight(b: vec3f, s: vec3f) -> vec3f {
  let multiply = b * 2 * s;
  let screen = b + (2 * s - 1) - b * (2 * s - 1);
  return select(screen, multiply, s <= vec3f(0.5));
}

fn softLight(b: vec3f, s: vec3f) -> vec3f {
  let darker = b - (1 - 2 * s) * b * (1 - b);
  let d = select(sqrt(b), ((16 * b - 12) * b + 4) * b, b <= vec3f(0.25));
  return select(b + (2 * s - 1) * (d - b), darker, s <= vec3f(0.5));
}

fn colorDodge(b: vec3f, s: vec3f) -> vec3f {
  let top = max(vec3f(1), b);
  let dodged = min(top, b / max(1 - s, vec3f(1e-6)));
  return select(select(dodged, top, s >= vec3f(1)), vec3f(0), b <= vec3f(0));
}

fn colorBurn(b: vec3f, s: vec3f) -> vec3f {
  let burned = 1 - min(vec3f(1), (1 - b) / max(s, vec3f(1e-6)));
  return select(select(burned, vec3f(0), s <= vec3f(0)), b, b >= vec3f(1));
}

fn lum(c: vec3f) -> f32 {
  return dot(c, vec3f(0.3, 0.59, 0.11));
}

fn clipColor(c: vec3f) -> vec3f {
  let l = lum(c);
  let low = min(min(c.r, c.g), c.b);
  let high = max(max(c.r, c.g), c.b);
  if (low < 0) { return l + (c - l) * l / (l - low); }
  if (high > 1) { return l + (c - l) * (1 - l) / (high - l); }
  return c;
}

fn setLum(c: vec3f, l: f32) -> vec3f {
  return clipColor(c + (l - lum(c)));
}

fn sat(c: vec3f) -> f32 {
  return max(max(c.r, c.g), c.b) - min(min(c.r, c.g), c.b);
}

fn setSat(c: vec3f, s: f32) -> vec3f {
  let spread = sat(c);
  if (spread <= 0) { return vec3f(0); }
  return (c - min(min(c.r, c.g), c.b)) * s / spread;
}

fn colorKind(mode: u32, under: vec3f, over: vec3f) -> vec3f {
  let b = clamp(under, vec3f(0), vec3f(1));
  let s = clamp(over, vec3f(0), vec3f(1));
  switch mode {
    case 14u: { return setLum(setSat(s, sat(b)), lum(b)); }
    case 15u: { return setLum(setSat(b, sat(s)), lum(b)); }
    case 16u: { return setLum(s, lum(b)); }
    default: { return setLum(b, lum(s)); }
  }
}

fn mixed(mode: u32, b: vec3f, s: vec3f) -> vec3f {
  switch mode {
    case 1u: { return b + s; }
    case 2u: { return b + s - b * s; }
    case 3u: { return max(b, s); }
    case 4u: { return b * s; }
    case 5u: { return min(b, s); }
    case 6u: { return max(b - s, vec3f(0)); }
    case 7u: { return hardLight(s, b); }
    case 8u: { return abs(b - s); }
    case 9u: { return b + s - 2 * b * s; }
    case 10u: { return softLight(b, s); }
    case 11u: { return hardLight(b, s); }
    case 12u: { return colorDodge(b, s); }
    case 13u: { return colorBurn(b, s); }
    case 14u, 15u, 16u, 17u: { return colorKind(mode, b, s); }
    default: { return s; }
  }
}`;

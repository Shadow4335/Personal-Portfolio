// Render side of the particle layers: wake trail, drifting dust that streaks with scroll speed, and sparkle that
// twinkles on a sphere around the camera. All additive, soft, and drawn as screen-facing quads.
import { Camera, world_to_clip } from "./common.wgsl";
import { hash3 } from "@vgpu/wgsl-std/hash";

struct PU {
  cam: vec4f,      // xyz camera, w dust box size
  camVel: vec4f,   // xyz camera velocity (units/s), w streak seconds
  vp: vec4f,       // viewport w, h (CSS px), time, dust point size px
  amt: vec4f,      // dust, trail, sparkle amounts, trail life
  sky: vec4f,      // sparkle radius, moon radius, 0, 0
  moon: vec4f,     // xyz Moon position
}
@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var<uniform> u: PU;
@group(0) @binding(2) var<storage, read> trail: array<vec4f>;
@group(0) @binding(3) var<storage, read> dust: array<vec4f>;

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) color: vec4f,
}

const CORNERS = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(-1, 1), vec2f(-1, 1), vec2f(1, -1), vec2f(1, 1));

fn hidden() -> VOut {
  var o: VOut;
  o.pos = vec4f(0.0, 0.0, 2.0, 1.0);
  o.uv = vec2f(0.0);
  o.color = vec4f(0.0);
  return o;
}

// a round soft sprite of `px` pixels at a world position
fn sprite(world: vec3f, corner: vec2f, px: f32, color: vec4f) -> VOut {
  let c = world_to_clip(camera, world);
  if (c.w <= 0.0) { return hidden(); }
  var o: VOut;
  o.pos = vec4f(c.xy + corner * px / u.vp.xy * 2.0 * c.w, c.z, c.w);
  o.uv = corner;
  o.color = color;
  return o;
}

@vertex fn vs_trail(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VOut {
  let p = trail[ii * 2u];
  let life = u.amt.w;
  let k = clamp(1.0 - p.w / life, 0.0, 1.0);
  if (k <= 0.0 || u.amt.y <= 0.0) { return hidden(); }
  let seed = trail[ii * 2u + 1u].w;
  let warm = mix(vec3f(1.0, 0.35, 0.12), vec3f(1.0, 0.9, 0.7), k * k);
  return sprite(p.xyz, CORNERS[vi], 1.0 + 1.8 * k, vec4f(warm, k * k * 0.4 * u.amt.y * (0.6 + 0.4 * seed)));
}

@vertex fn vs_dust(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VOut {
  let q = dust[ii * 2u];
  let box = u.cam.w;
  let p = u.cam.xyz + q.xyz * box;
  let edge = 1.0 - smoothstep(0.38, 0.5, max(abs(q.x), max(abs(q.y), abs(q.z))));
  let c0 = world_to_clip(camera, p);
  let c1 = world_to_clip(camera, p - u.camVel.xyz * u.camVel.w);
  if (c0.w <= 0.0 || c1.w <= 0.0 || u.amt.x <= 0.0) { return hidden(); }
  let n0 = c0.xy / c0.w;
  let n1 = c1.xy / c1.w;
  let d = (n0 - n1) * u.vp.xy * 0.5;        // streak in pixels
  let len = length(d);
  var axis = vec2f(1.0, 0.0);
  if (len > 1e-4) { axis = d / len; }
  let perp = vec2f(-axis.y, axis.x);
  let half = u.vp.w * (0.7 + 0.6 * q.w);
  let corner = CORNERS[vi];
  // quad from the old position to the new one, a little wider than the mote
  let t = corner.x * 0.5 + 0.5;
  let base = mix(n1, n0, t);
  let offPx = axis * corner.x * half + perp * corner.y * half;
  var o: VOut;
  o.pos = vec4f((base + offPx / u.vp.xy * 2.0) * c0.w, c0.z, c0.w);
  o.uv = vec2f(corner.x * (1.0 + len / (2.0 * half)), corner.y);
  let fadeIn = smoothstep(0.0, 0.04 * box, length(q.xyz * box));
  o.color = vec4f(vec3f(0.75, 0.82, 1.0), edge * fadeIn * 0.5 * u.amt.x);
  return o;
}

@vertex fn vs_sparkle(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VOut {
  let h = hash3(vec3f(f32(ii), 17.0, 3.0));
  let h2 = hash3(vec3f(f32(ii), 91.0, 5.0));
  let z = h.x * 2.0 - 1.0;
  let a = h.y * 6.283185307;
  let r = sqrt(1.0 - z * z);
  let dir = vec3f(r * cos(a), z, r * sin(a));
  // hide stars that would shine through a body: ray vs Earth (unit sphere) and the Moon
  let cam = u.cam.xyz;
  let b = dot(cam, dir);
  let disc = b * b - (dot(cam, cam) - 1.0);
  if (disc > 0.0 && -b - sqrt(disc) > 0.0) { return hidden(); }
  let mc = cam - u.moon.xyz;
  let mb = dot(mc, dir);
  let md = mb * mb - (dot(mc, mc) - u.sky.y * u.sky.y);
  if (md > 0.0 && -mb - sqrt(md) > 0.0) { return hidden(); }
  let tw = 0.5 + 0.5 * sin(u.vp.z * (0.8 + 3.0 * h.z) + h2.x * 6.283185307);
  let tint = mix(vec3f(0.7, 0.8, 1.0), vec3f(1.0, 0.9, 0.75), h2.y);
  let size = 1.2 + 2.6 * h2.z * h2.z;
  return sprite(cam + dir * u.sky.x, CORNERS[vi], size * (0.7 + 0.5 * tw), vec4f(tint, (0.25 + 0.75 * tw) * (0.3 + 0.7 * h2.z) * u.amt.z));
}

@fragment fn fs_point(in: VOut) -> @location(0) vec4f {
  let r2 = dot(in.uv, in.uv);
  let a = exp(-r2 * 3.5) * in.color.a;
  let c = in.color.rgb * a;
  return vec4f(c, a); // premultiplied
}

// dust streaks: the quad is longer than it is wide, so soften along its length separately
@fragment fn fs_streak(in: VOut) -> @location(0) vec4f {
  let a = exp(-(in.uv.x * in.uv.x * 0.6 + in.uv.y * in.uv.y * 3.5)) * in.color.a;
  return vec4f(in.color.rgb * a, a);
}

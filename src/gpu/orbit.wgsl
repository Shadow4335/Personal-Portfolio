// The ISS orbit ring (a fading trail behind the station) and the glowing marker used when the model is too small
// to read. Both add light in display space, like the WebGL versions they replace, so the planet can hide them.
import { Camera, world_to_clip } from "./common.wgsl";

struct OrbitU {
  iss: vec4f,      // xyz station position (world), w orbit radius
  normal: vec4f,   // xyz orbit normal (world)
  params: vec4f,   // ring amount, glow amount, time, glow size in pixels
  viewport: vec4f, // width, height in CSS pixels
}
@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var<uniform> o: OrbitU;

const TAU: f32 = 6.283185307;
const RING_N: f32 = 360.0;

struct RingOut {
  @builtin(position) pos: vec4f,
  @location(0) behind: f32,
}

@vertex fn vs_ring(@builtin(vertex_index) i: u32) -> RingOut {
  let u = normalize(o.iss.xyz);
  let v = cross(normalize(o.normal.xyz), u); // direction of travel
  let phi = f32(i) / RING_N * TAU;            // 0 at the station, growing ahead of it
  var out: RingOut;
  out.pos = world_to_clip(camera, (u * cos(phi) + v * sin(phi)) * o.iss.w);
  out.behind = fract(-f32(i) / RING_N);       // how far behind the station this point is, 0..1
  return out;
}

@fragment fn fs_ring(in: RingOut) -> @location(0) vec4f {
  let a = (0.22 + 0.6 * exp(-in.behind * 7.0)) * o.params.x;
  let c = vec3f(0.72, 0.82, 1.0) * a;
  return vec4f(c, max(c.r, max(c.g, c.b)));
}

struct GlowOut {
  @builtin(position) pos: vec4f,
  @location(0) p: vec2f,
}

@vertex fn vs_glow(@builtin(vertex_index) i: u32) -> GlowOut {
  var corners = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(-1, 1), vec2f(-1, 1), vec2f(1, -1), vec2f(1, 1));
  let c = world_to_clip(camera, o.iss.xyz);
  let off = corners[i] * (o.params.w * 0.5) / o.viewport.xy * 2.0 * c.w;
  var out: GlowOut;
  out.pos = vec4f(c.xy + off, c.z, c.w);
  out.p = corners[i];
  return out;
}

@fragment fn fs_glow(in: GlowOut) -> @location(0) vec4f {
  let r = length(in.p);
  let core = 1.0 - smoothstep(0.09, 0.18, r);
  let halo = exp(-r * r * 7.0) * (0.3 + 0.12 * sin(o.params.z * 2.2));
  let c = (vec3f(1.0, 0.96, 0.9) * core + vec3f(1.0, 0.353, 0.122) * halo) * o.params.y;
  return vec4f(c, max(c.r, max(c.g, c.b)));
}

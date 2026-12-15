// Moon: LRO colour mosaic, LOLA height turned into relief in the shader, a soft but accurate terminator,
// brightening toward full phase, and faint earthshine on the dark side. The near side faces Earth.
import { Camera, world_to_clip, present } from "./common.wgsl";
import { fbmSimplex3d } from "@vgpu/wgsl-std/noise/simplex";

struct MoonU {
  center: vec4f,   // xyz world position, w radius
  ax: vec4f,       // object x (east at lon 0) in world
  ay: vec4f,       // object y (north) in world
  az: vec4f,       // object z (lon 0, faces Earth) in world
  sun: vec4f,      // xyz toward the sun
  earth: vec4f,    // xyz toward Earth, w earthshine gain
  params: vec4f,   // exposure, close-up detail 0..1, relief strength, 0
}
@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var<uniform> m: MoonU;
@group(0) @binding(2) var colorTex: texture_2d<f32>;
@group(0) @binding(3) var heightTex: texture_2d<f32>;
@group(0) @binding(4) var samp: sampler;

const TAU: f32 = 6.283185307;
const PI: f32 = 3.141592654;

fn to_world(p: vec3f) -> vec3f { return m.ax.xyz * p.x + m.ay.xyz * p.y + m.az.xyz * p.z; }

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) obj: vec3f,
  @location(1) world: vec3f,
}

@vertex fn vs_main(@location(0) position: vec3f) -> VOut {
  var o: VOut;
  let w = m.center.xyz + to_world(position) * m.center.w;
  o.pos = world_to_clip(camera, w);
  o.obj = position;
  o.world = w;
  return o;
}

fn dir_to_uv(n: vec3f) -> vec2f {
  return vec2f(atan2(n.x, n.z) / TAU + 0.5, 0.5 - asin(clamp(n.y, -1.0, 1.0)) / PI);
}

fn srgb_to_linear(c: vec3f) -> vec3f {
  return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045));
}

@fragment fn fs_main(in: VOut) -> @location(0) vec4f {
  let n = normalize(in.obj);
  let sun = normalize(m.sun.xyz);
  let V = normalize(camera.pos.xyz - in.world);
  let uv = dir_to_uv(n);
  var dx = dpdx(uv);
  var dy = dpdy(uv);
  dx.x = dx.x - floor(dx.x + 0.5);
  dy.x = dy.x - floor(dy.x + 0.5);
  let detail = m.params.y;

  // albedo: LRO mosaic (display-referred greys) scaled to the Moon's real, very dark reflectance
  var alb = srgb_to_linear(textureSampleGrad(colorTex, samp, uv, dx, dy).rgb) * 0.55;
  if (detail > 0.01) {
    alb = alb * (1.0 + detail * 0.3 * fbmSimplex3d(n * 220.0, 4, 2.1, 0.55));
  }

  // relief: height gradient (Sobel over one texel) -> tilt in the east/north frame, exaggerated for visibility
  let dims = vec2f(textureDimensions(heightTex, 0));
  let t = 1.0 / dims;
  let h = array<f32, 9>(
    textureSampleGrad(heightTex, samp, uv + vec2f(-t.x, -t.y), dx, dy).r,
    textureSampleGrad(heightTex, samp, uv + vec2f(0.0, -t.y), dx, dy).r,
    textureSampleGrad(heightTex, samp, uv + vec2f(t.x, -t.y), dx, dy).r,
    textureSampleGrad(heightTex, samp, uv + vec2f(-t.x, 0.0), dx, dy).r,
    0.0,
    textureSampleGrad(heightTex, samp, uv + vec2f(t.x, 0.0), dx, dy).r,
    textureSampleGrad(heightTex, samp, uv + vec2f(-t.x, t.y), dx, dy).r,
    textureSampleGrad(heightTex, samp, uv + vec2f(0.0, t.y), dx, dy).r,
    textureSampleGrad(heightTex, samp, uv + vec2f(t.x, t.y), dx, dy).r,
  );
  let gx = (h[2] + 2.0 * h[5] + h[8]) - (h[0] + 2.0 * h[3] + h[6]); // toward east
  let gy = (h[0] + 2.0 * h[1] + h[2]) - (h[6] + 2.0 * h[7] + h[8]); // toward north (image y is down)
  let cosLat = max(sqrt(max(1.0 - n.y * n.y, 0.0)), 0.05);
  let east = normalize(vec3f(n.z, 0.0, -n.x) + vec3f(1e-6, 0.0, 0.0));
  let north = cross(n, east);
  var tilt = (east * gx / cosLat + north * gy) * m.params.z;
  if (detail > 0.01) {
    let e = 0.004;
    let f0 = fbmSimplex3d(n * 150.0, 4, 2.1, 0.5);
    let fx = fbmSimplex3d((n + east * e) * 150.0, 4, 2.1, 0.5);
    let fy = fbmSimplex3d((n + north * e) * 150.0, 4, 2.1, 0.5);
    tilt = tilt + (east * (fx - f0) + north * (fy - f0)) * (1.0 / e) * 0.0013 * detail;
  }
  let N = normalize(to_world(normalize(n - tilt)));
  let Ng = to_world(n);

  let mu0 = max(dot(N, sun), 0.0);
  let mu = max(dot(N, V), 1e-3);
  // Lommel-Seeliger leaning toward Lambert, then the opposition surge near full phase
  var brdf = mix(mu0, 2.0 * mu0 / (mu0 + mu), 0.3);
  brdf = brdf * smoothstep(-0.03, 0.05, dot(Ng, sun));
  brdf = brdf * (1.0 + 0.35 * smoothstep(0.93, 1.0, dot(sun, V)));
  var col = alb * vec3f(1.0, 0.96, 0.9) * 3.2 * brdf;
  col = col + alb * vec3f(0.5, 0.6, 0.8) * max(dot(N, normalize(m.earth.xyz)), 0.0) * m.earth.w;
  return present(col, m.params.x, 1.0);
}

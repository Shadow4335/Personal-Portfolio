// Moon: LRO colour mosaic, LOLA height turned into relief and cast shadows in the shader, a soft terminator,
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
  params: vec4f,   // exposure, close-up detail 0..1, relief strength, shadow march steps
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

// height scale in Moon radii: the map's full range is about 20 km, exaggerated to read at screen size
const HEIGHT_SPAN: f32 = 0.022;
const SHADOW_REACH: f32 = 0.08; // radians of arc, ~140 km

// 0 in shadow .. 1 lit: march over the height map toward a low sun and see whether terrain rises above the ray
fn terrain_shadow(n: vec3f, s: vec3f, dx: vec2f, dy: vec2f, steps: i32) -> f32 {
  let mu = dot(n, s);
  if (mu > 0.5 || mu < -0.08 || steps < 1) { return 1.0; }
  let tangent = s - n * mu;
  let len = length(tangent);
  if (len < 1e-4) { return 1.0; }
  let dir = tangent / len;
  let slope = mu / len; // tan of the sun's elevation
  let h0 = textureSampleGrad(heightTex, samp, dir_to_uv(n), dx, dy).r * HEIGHT_SPAN;
  var over = 0.0;
  for (var i = 1; i <= steps; i = i + 1) {
    let d = SHADOW_REACH * pow(f32(i) / f32(steps), 1.6); // closer steps near the point
    let h = textureSampleGrad(heightTex, samp, dir_to_uv(normalize(n + dir * d)), dx, dy).r * HEIGHT_SPAN;
    over = max(over, (h - (h0 + d * slope + 0.5 * d * d)) / d);
  }
  return 1.0 - smoothstep(0.0, 0.035, over);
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
  let base = srgb_to_linear(textureSampleGrad(colorTex, samp, uv, dx, dy).rgb);
  // the mosaic is evened out for mapping: push its contrast so maria and ray craters read as they do in the sky
  let luma = max(dot(base, vec3f(0.2126, 0.7152, 0.0722)), 1e-4);
  var alb = base * pow(luma / 0.2, 0.35) * 0.55;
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
  // per-texel differences shrink as the map gets finer: scale by its width so the slope stays the same
  var tilt = (east * gx / cosLat + north * gy) * m.params.z * (dims.x / 1024.0);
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
  let sunObj = vec3f(dot(sun, m.ax.xyz), dot(sun, m.ay.xyz), dot(sun, m.az.xyz));
  brdf = brdf * mix(0.04, 1.0, terrain_shadow(n, sunObj, dx, dy, i32(m.params.w)));
  // with the sun behind the viewer, terrain hides its own shadows and the relief washes out, as at full Moon
  let mug0 = max(dot(Ng, sun), 0.0);
  let smooth_brdf = mix(mug0, 2.0 * mug0 / (mug0 + max(dot(Ng, V), 1e-3)), 0.3);
  brdf = mix(brdf, smooth_brdf, 0.8 * smoothstep(0.55, 0.95, dot(sun, V)));
  var col = alb * vec3f(1.0, 0.96, 0.9) * 3.2 * brdf;
  col = col + alb * vec3f(0.5, 0.6, 0.8) * max(dot(N, normalize(m.earth.xyz)), 0.0) * m.earth.w;
  return present(col, m.params.x, 1.0);
}

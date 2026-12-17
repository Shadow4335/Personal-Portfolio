// Earth: Blue Marble day side, city lights, ocean glint, relief, real drifting cloud cover with relief and shadows.
// Frame: lon 0 faces +z, east toward +x, north +y (same as the WebGL scene), so the two renderers agree.
import { Camera, world_to_clip, present } from "./common.wgsl";
import { fbmSimplex3d } from "@vgpu/wgsl-std/noise/simplex";
import { hash3 } from "@vgpu/wgsl-std/hash";

struct EarthU {
  sun: vec4f,     // xyz toward the sun
  spin: vec4f,    // cos, sin of the Earth's rotation about +y, cloud drift angle (radians), seconds
  params: vec4f,  // exposure, lights gain, close-up detail 0..1, 0
}
@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var<uniform> u: EarthU;
@group(0) @binding(2) var colorTex: texture_2d<f32>;
@group(0) @binding(3) var lightsTex: texture_2d<f32>;
@group(0) @binding(4) var specTex: texture_2d<f32>;
@group(0) @binding(5) var normalTex: texture_2d<f32>;
@group(0) @binding(6) var samp: sampler;
@group(0) @binding(7) var cloudTex: texture_2d<f32>;

const TAU: f32 = 6.283185307;
const PI: f32 = 3.141592654;

fn rot_y(p: vec3f, c: f32, s: f32) -> vec3f {
  return vec3f(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
}

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) obj: vec3f,
  @location(1) world: vec3f,
}

@vertex fn vs_main(@location(0) position: vec3f, @location(1) normal: vec3f) -> VOut {
  var o: VOut;
  let w = rot_y(position, u.spin.x, u.spin.y);
  o.pos = world_to_clip(camera, w);
  o.obj = position;
  o.world = w;
  return o;
}

fn dir_to_uv(n: vec3f) -> vec2f {
  return vec2f(atan2(n.x, n.z) / TAU + 0.5, 0.5 - asin(clamp(n.y, -1.0, 1.0)) / PI);
}

// clouds: real satellite cover, 0..1 at an object-space direction, drifting eastward with the cloud angle
fn clouds(n: vec3f, dx: vec2f, dy: vec2f, detail: f32) -> f32 {
  let uv = dir_to_uv(n) - vec2f(u.spin.z / TAU, 0.0);
  var f = textureSampleGrad(cloudTex, samp, uv, dx, dy).r;
  if (detail > 0.01) {
    // the map's texels are ~10 km: fray the edges with fine noise that drifts with the clouds
    let p = rot_y(n, cos(-u.spin.z), sin(-u.spin.z));
    let grain = fbmSimplex3d(p * 260.0, 4, 2.2, 0.55) + 0.5 * fbmSimplex3d(p * 1300.0, 2, 2.0, 0.5);
    f = clamp(f + grain * detail * 1.4 * f * (1.0 - 0.6 * f), 0.0, 1.0);
  }
  return smoothstep(0.02, 0.92, f);
}

// fine point lights for close range: only the 2x2x2 nearest cells matter for small radii
fn towns(x: vec3f) -> f32 {
  let i = floor(x) + step(vec3f(0.5), fract(x)) - 1.0;
  var s = 0.0;
  for (var k = 0; k < 2; k = k + 1) {
    for (var j = 0; j < 2; j = j + 1) {
      for (var l = 0; l < 2; l = l + 1) {
        let cell = i + vec3f(f32(l), f32(j), f32(k));
        let h = hash3(cell);
        let c = cell + h - x;
        s = s + step(0.45, h.z) * exp(-dot(c, c) / (0.012 + 0.03 * h.y));
      }
    }
  }
  return s;
}

@fragment fn fs_main(in: VOut) -> @location(0) vec4f {
  let n = normalize(in.obj);
  let cs = u.spin.x;
  let sn = u.spin.y;
  let sunW = normalize(u.sun.xyz);
  let sunO = vec3f(sunW.x * cs - sunW.z * sn, sunW.y, sunW.x * sn + sunW.z * cs); // sun in object space
  var N = rot_y(n, cs, sn);
  let V = normalize(camera.pos.xyz - in.world);

  let uv = dir_to_uv(n);
  // derivatives with the longitude wrap removed, so mip selection has no seam at the antimeridian
  var dx = dpdx(uv);
  var dy = dpdy(uv);
  dx.x = dx.x - floor(dx.x + 0.5);
  dy.x = dy.x - floor(dy.x + 0.5);

  var albedo = textureSampleGrad(colorTex, samp, uv, dx, dy).rgb;
  var lights = textureSampleGrad(lightsTex, samp, uv, dx, dy).rgb;
  let detail = u.params.z;
  if (detail > 0.01) {
    // the maps run out of texels near the ground: break up the blur with fine terrain grain and point-like towns
    albedo = albedo * (1.0 + detail * 0.55 * (fbmSimplex3d(n * 700.0, 3, 2.1, 0.55) + 0.6 * fbmSimplex3d(n * 3100.0, 2, 2.0, 0.5)));
    lights = lights * mix(1.0, 0.1 + 2.4 * towns(n * 900.0), detail);
  }
  let ocean = textureSampleGrad(specTex, samp, uv, dx, dy).r;
  let nm = textureSampleGrad(normalTex, samp, uv, dx, dy).rgb * 2.0 - 1.0;

  // relief on land: tangent frame from the geographic axes (east, north), map is green-down
  let east = normalize(vec3f(n.z, 0.0, -n.x) + vec3f(1e-6, 0.0, 0.0));
  let north = cross(n, east);
  let relief = (east * nm.x - north * nm.y) * 0.55 * (1.0 - ocean);
  N = normalize(N + rot_y(relief, cs, sn));
  let Ng = rot_y(n, cs, sn);

  let NL = dot(Ng, sunW);
  let NLr = dot(N, sunW);

  let cloud = clouds(n, dx, dy, detail);
  // the shadow falls away from the sun, further as the sun gets lower
  let sunT = sunO - n * dot(sunO, n);
  let cshadow = clouds(normalize(n + sunT * (0.0022 / max(NL, 0.2))), dx, dy, detail);
  // cloud tops have shape: thicker is higher, so the coverage gradient tilts the lighting
  let texel = 2.0 / vec2f(textureDimensions(cloudTex, 0));
  let step_e = texel.x * TAU * max(sqrt(1.0 - n.y * n.y), 0.05);
  let step_n = texel.y * PI;
  let gE = clouds(normalize(n + east * step_e), dx, dy, detail) - clouds(normalize(n - east * step_e), dx, dy, detail);
  let gN = clouds(normalize(n + north * step_n), dx, dy, detail) - clouds(normalize(n - north * step_n), dx, dy, detail);
  let Nc = rot_y(normalize(n - (east * gE + north * gN) * 0.45), cs, sn);

  let sunC = vec3f(1.0, 0.96, 0.9) * 3.2;
  let day = max(NLr, 0.0) * smoothstep(-0.02, 0.06, NL);
  let redden = mix(vec3f(1.0, 0.42, 0.16), vec3f(1.0), smoothstep(-0.02, 0.3, NL));
  var col = albedo * sunC * redden * day;
  col = col + albedo * vec3f(0.9, 0.45, 0.25) * 0.3 * exp(-pow((NL + 0.02) / 0.05, 2.0));

  // ocean glint: a tight sun-mirror plus a broad sheen, Fresnel-weighted
  let H = normalize(sunW + V);
  let NH = max(dot(Ng, H), 0.0);
  let fr = 0.02 + 0.98 * pow(1.0 - max(dot(Ng, V), 0.0), 5.0);
  let glint = (pow(NH, 300.0) * 5.0 + pow(NH, 28.0) * 0.12) * (0.35 + fr);
  col = col + sunC * redden * glint * max(NL, 0.0) * ocean * (1.0 - cloud);

  col = col * (1.0 - 0.6 * cshadow * (1.0 - 0.5 * cloud) * smoothstep(0.0, 0.2, NL));
  // high tops stay sunlit a little past the ground's terminator
  let cLit = max(dot(Nc, sunW), 0.0) * smoothstep(-0.1, 0.06, NL) * 0.9 + 0.1 * smoothstep(-0.12, 0.08, NL);
  let cc = vec3f(0.9, 0.92, 0.95) * sunC * mix(vec3f(1.0, 0.45, 0.2), vec3f(1.0), smoothstep(-0.06, 0.3, NL)) * cLit;
  col = mix(col, cc, cloud * 0.97);
  col = col + vec3f(0.6, 0.7, 0.9) * 0.006 * cloud * (1.0 - max(NL, 0.0));

  let night = 1.0 - smoothstep(-0.16, 0.02, NL);
  col = col + lights * vec3f(1.0, 0.72, 0.42) * 1.5 * night * (1.0 - cloud * 0.85) * u.params.y;

  return present(col, u.params.x, 1.0);
}

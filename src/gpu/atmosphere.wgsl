// Single-scattering atmosphere (Rayleigh + Mie + ozone, Chapman approximation for the sun path), marched along the
// view ray through a shell around Earth. Same model and constants as the WebGL scene, so the two renderers agree.
import { Camera, world_to_clip, to_srgb, aces } from "./common.wgsl";

struct AtmoU {
  sun: vec4f,       // xyz toward the sun
  betaR: vec4f,     // Rayleigh coefficients
  ozone: vec4f,     // ozone absorption
  coef: vec4f,      // betaM, Hr, Hm, intensity
  misc: vec4f,      // twilight, exposure, steps, top-of-atmosphere radius
}
@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var<uniform> a: AtmoU;

struct VOut { @builtin(position) pos: vec4f, @location(0) world: vec3f }

@vertex fn vs_main(@location(0) position: vec3f) -> VOut {
  var o: VOut;
  o.pos = world_to_clip(camera, position);
  o.world = position;
  return o;
}

fn ray_sphere(ro: vec3f, rd: vec3f, r: f32) -> vec2f {
  let b = dot(ro, rd);
  let c = dot(ro, ro) - r * r;
  var h = b * b - c;
  if (h < 0.0) { return vec2f(1e9, -1e9); }
  h = sqrt(h);
  return vec2f(-b - h, -b + h);
}

fn chapman(X: f32, h: f32, mu: f32) -> f32 {
  let c = sqrt(X + h);
  if (mu >= 0.0) { return c / (c * mu + 1.0) * exp(-h); }
  let x0 = sqrt(1.0 - mu * mu) * (X + h);
  return 2.0 * sqrt(x0) * exp(X - x0) - c / (1.0 - c * mu) * exp(-h);
}

fn ign(p: vec2f) -> f32 {
  return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715))));
}

@fragment fn fs_main(in: VOut) -> @location(0) vec4f {
  let ro = camera.pos.xyz;
  let rd = normalize(in.world - ro);
  let sun = normalize(a.sun.xyz);
  let betaM = a.coef.x;
  let Hr = a.coef.y;
  let Hm = a.coef.z;
  let ta = ray_sphere(ro, rd, a.misc.w);
  if (ta.y <= 0.0) { discard; }
  let t0 = max(ta.x, 0.0);
  var t1 = ta.y;
  let tp = ray_sphere(ro, rd, 1.0);
  if (tp.x > 0.0) { t1 = min(t1, tp.x); }
  let steps = i32(a.misc.z);
  let seg = (t1 - t0) / f32(steps);
  let jit = ign(in.pos.xy);
  var sumR = vec3f(0.0);
  var sumM = vec3f(0.0);
  var odR = 0.0;
  var odM = 0.0;
  for (var i = 0; i < steps; i = i + 1) {
    let p = ro + rd * (t0 + (f32(i) + jit) * seg);
    let r = length(p);
    let h = max(r - 1.0, 0.0);
    let dR = exp(-h / Hr) * seg;
    let dM = exp(-h / Hm) * seg;
    odR = odR + dR * 0.5;
    odM = odM + dM * 0.5;
    let mu = dot(p, sun) / r;
    let muH = -sqrt(max(0.0, 1.0 - 1.0 / (r * r)));
    let sh = smoothstep(muH - 0.02, muH + 0.02, mu);
    let muc = max(mu, muH);
    let lR = Hr * chapman(1.0 / Hr, h / Hr, muc);
    let lM = Hm * chapman(1.0 / Hm, h / Hm, muc);
    let att = exp(-((a.betaR.xyz + a.ozone.xyz) * (odR + lR) + betaM * 1.1 * (odM + lM))) * sh;
    sumR = sumR + dR * att;
    sumM = sumM + dM * att;
    odR = odR + dR * 0.5;
    odM = odM + dM * 0.5;
  }
  let ct = dot(rd, sun);
  let pR = 0.0597 * (1.0 + ct * ct);
  let g = 0.76;
  let pM = 0.1194 * ((1.0 - g * g) * (1.0 + ct * ct)) / ((2.0 + g * g) * pow(1.0 + g * g - 2.0 * g * ct, 1.5));
  var col = a.coef.w * (sumR * a.betaR.xyz * pR + sumM * betaM * pM);
  let tr = exp(-((a.betaR.xyz + a.ozone.xyz) * odR + betaM * 1.1 * odM));
  // stand-in for multiple scattering: deep blue pre-dawn sky, brighter toward the horizon and the sun
  let bb = dot(ro, rd);
  var dmin = length(ro);
  if (bb < 0.0) { dmin = sqrt(max(dot(ro, ro) - bb * bb, 0.0)); }
  col = col + a.misc.x * vec3f(0.007, 0.02, 0.065) * (1.0 - tr.z) * (0.5 + 0.5 * max(ct, 0.0)) * mix(0.25, 1.0, smoothstep(0.996, 1.0015, dmin));
  let alpha = 1.0 - dot(tr, vec3f(0.3333));
  let display = to_srgb(aces(col * a.misc.y)) + (jit - 0.5) / 255.0;
  return vec4f(display, alpha); // premultiplied: scattered light is already "colour * coverage"
}

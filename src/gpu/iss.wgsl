// The ISS model. Every part is one instance of a box or a cylinder generated in the vertex shader from the part
// table, so there are no vertex buffers. Truss axis = model x; the arrays turn about it to face the sun.
import { Camera, world_to_clip, present } from "./common.wgsl";

struct Part {
  pos: vec4f,   // xyz offset in station units, w kind (0 box, 1 cylinder)
  size: vec4f,  // xyz size, w material (0 hull, 1 panel, 2 radiator)
  r0: vec4f,    // rotation matrix rows
  r1: vec4f,
  r2: vec4f,
}
struct IssU {
  center: vec4f,  // xyz world position, w world length of the station
  ax: vec4f,      // model x (truss) in world
  ay: vec4f,      // model y (up)
  az: vec4f,      // model z (flight)
  sun: vec4f,     // xyz toward the sun in the model frame, w panel angle about x
  params: vec4f,  // exposure, opacity, 0, 0
  parts: array<Part, 64>,
}
@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var<uniform> iss: IssU;

const SEG: u32 = 12u;
const VERTS_PER_PART: u32 = 144u; // 12 segments * (6 side + 3 + 3 cap) = 144 >= 36 for a box

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) normal: vec3f,
  @location(1) @interpolate(flat) material: f32,
  @location(2) local: vec3f,
}

fn rot(p: Part, v: vec3f) -> vec3f {
  return vec3f(dot(p.r0.xyz, v), dot(p.r1.xyz, v), dot(p.r2.xyz, v));
}

// unit-cube corner and normal for vertex index 0..35
fn cube_vertex(i: u32) -> array<vec3f, 2> {
  let face = i / 6u;
  let k = i % 6u;
  var idx = array<u32, 6>(0u, 1u, 2u, 0u, 2u, 3u);
  let c = idx[k];
  var u = vec2f(-1.0, -1.0);
  if (c == 1u) { u = vec2f(1.0, -1.0); }
  if (c == 2u) { u = vec2f(1.0, 1.0); }
  if (c == 3u) { u = vec2f(-1.0, 1.0); }
  var n = vec3f(0.0);
  var p = vec3f(0.0);
  let s = select(-1.0, 1.0, face % 2u == 0u);
  if (face < 2u) { n = vec3f(s, 0.0, 0.0); p = vec3f(s, u.x * s, u.y); }
  else if (face < 4u) { n = vec3f(0.0, s, 0.0); p = vec3f(u.x, s, u.y * s); }
  else { n = vec3f(0.0, 0.0, s); p = vec3f(u.x * s, u.y, s); }
  return array<vec3f, 2>(p * 0.5, n);
}

// cylinder along z, diameter 1, length 1: 12 segments, side then caps
fn cyl_vertex(i: u32) -> array<vec3f, 2> {
  let seg = i / 12u;
  let k = i % 12u;
  let a0 = f32(seg) / f32(SEG) * 6.283185307;
  let a1 = f32(seg + 1u) / f32(SEG) * 6.283185307;
  if (k < 6u) {
    var idx = array<u32, 6>(0u, 1u, 2u, 0u, 2u, 3u);
    let c = idx[k];
    let a = select(a0, a1, c == 1u || c == 2u);
    let z = select(-0.5, 0.5, c >= 2u);
    return array<vec3f, 2>(vec3f(cos(a) * 0.5, sin(a) * 0.5, z), vec3f(cos(a), sin(a), 0.0));
  }
  let top = k >= 9u;
  let z = select(-0.5, 0.5, top);
  let nz = select(-1.0, 1.0, top);
  let j = (k - 6u) % 3u;
  var p = vec3f(0.0, 0.0, z);
  if (j == 1u) { p = vec3f(cos(a0) * 0.5, sin(a0) * 0.5, z); }
  if (j == 2u) { p = vec3f(cos(a1) * 0.5, sin(a1) * 0.5, z); }
  return array<vec3f, 2>(p, vec3f(0.0, 0.0, nz));
}

@vertex fn vs_main(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VOut {
  let part = iss.parts[ii];
  var o: VOut;
  var vp = vec3f(0.0);
  var vn = vec3f(0.0, 0.0, 1.0);
  let is_cyl = part.pos.w > 0.5;
  var valid = true;
  if (is_cyl) {
    let c = cyl_vertex(vi);
    vp = c[0];
    vn = c[1];
  } else {
    if (vi >= 36u) { valid = false; }
    else {
      let c = cube_vertex(vi);
      vp = c[0];
      vn = c[1];
    }
  }
  // local part -> station units
  var q = rot(part, vp * part.size.xyz) + part.pos.xyz;
  var nrm = rot(part, vn);
  // arrays and radiators turn about the truss (x) to face the sun
  if (part.size.w > 0.5) {
    let ca = cos(iss.sun.w);
    let sa = sin(iss.sun.w);
    q = vec3f(q.x, q.y * ca - q.z * sa, q.y * sa + q.z * ca);
    nrm = vec3f(nrm.x, nrm.y * ca - nrm.z * sa, nrm.y * sa + nrm.z * ca);
    // the mast joint stays put: the pivot is the truss, the panel centre sits at z offset, so rotate about x axis only
  }
  let wp = iss.center.xyz + (iss.ax.xyz * q.x + iss.ay.xyz * q.y + iss.az.xyz * q.z) * iss.center.w;
  o.normal = iss.ax.xyz * nrm.x + iss.ay.xyz * nrm.y + iss.az.xyz * nrm.z;
  o.material = part.size.w;
  o.local = q;
  o.pos = world_to_clip(camera, wp);
  if (!valid) { o.pos = vec4f(0.0, 0.0, 2.0, 1.0); } // outside the clip volume: dropped
  return o;
}

@fragment fn fs_main(in: VOut) -> @location(0) vec4f {
  var N = normalize(in.normal);
  // sun in world space
  let sunW = normalize(iss.ax.xyz * iss.sun.x + iss.ay.xyz * iss.sun.y + iss.az.xyz * iss.sun.z);
  let V = normalize(camera.pos.xyz - (iss.center.xyz + (iss.ax.xyz * in.local.x + iss.ay.xyz * in.local.y + iss.az.xyz * in.local.z) * iss.center.w));
  // parts are closed and convex, so the visible face is the one turned toward the camera; flip if the winding disagrees
  if (dot(N, V) < 0.0) { N = -N; }
  let nl = dot(N, sunW);
  let lit = max(nl, 0.0);
  let sunC = vec3f(1.0, 0.96, 0.9) * 3.2;
  var base = vec3f(0.62, 0.62, 0.64); // hull: painted aluminium
  var spec = 0.5;
  if (in.material > 1.5) { base = vec3f(0.8, 0.8, 0.82); spec = 0.2; }       // radiators
  if (in.material > 0.5 && in.material < 1.5) { base = vec3f(0.05, 0.1, 0.28); spec = 0.9; } // solar cells
  let H = normalize(sunW + V);
  let sp = pow(max(dot(N, H), 0.0), select(24.0, 90.0, in.material > 0.5 && in.material < 1.5)) * spec;
  // panels are lit from both faces (cells on one side, structure on the other)
  let twoSided = in.material > 0.5 && in.material < 1.5;
  let lam = select(lit, abs(nl), twoSided);
  var col = base * sunC * lam + sunC * sp * 0.5;
  // light bounced up from the sunlit Earth, so the shadow side is never pure black
  col = col + base * vec3f(0.35, 0.5, 0.8) * 0.35 * (0.5 - 0.5 * dot(N, iss.ay.xyz));
  col = col + base * vec3f(0.5, 0.6, 0.8) * 0.1;
  return present(col, iss.params.x, 1.0) * iss.params.y;
}

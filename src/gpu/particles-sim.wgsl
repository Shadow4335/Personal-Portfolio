// Compute side of the particle layers. Trail: a ring buffer of embers shed by the station. Dust: motes in a box
// that follows the camera, stored in box units so the field rescales smoothly as the camera climbs.
// Layout, two vec4f per particle: [pos.xyz, age or 0], [vel.xyz, seed].
import { hash3 } from "@vgpu/wgsl-std/hash";

struct Sim {
  cam: vec4f,    // xyz camera, w box size
  camDelta: vec4f, // xyz camera movement since the last frame
  a: vec4f,      // time, dt, trail emit start, trail emit count
  b: vec4f,      // trail count, dust count, trail life (s), 0
  iss: vec4f,    // xyz station position
}
@group(0) @binding(0) var<uniform> s: Sim;
@group(0) @binding(1) var<storage, read_write> trail: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> dust: array<vec4f>;

@compute @workgroup_size(64) fn cs_trail(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  let n = u32(s.b.x);
  if (i >= n) { return; }
  var p = trail[i * 2u];
  var v = trail[i * 2u + 1u];
  let rel = (i + n - u32(s.a.z)) % n;
  if (rel < u32(s.a.w)) {
    // respawn at the station with a little scatter, and a drift that fans the wake out
    let h = hash3(vec3f(f32(i), s.a.x * 37.0, v.w)) - 0.5;
    p = vec4f(s.iss.xyz + h * 0.0004, 0.0);
    v = vec4f(h.zxy * 0.0012, v.w);
  } else {
    p = vec4f(p.xyz + v.xyz * s.a.y, p.w + s.a.y);
  }
  trail[i * 2u] = p;
  trail[i * 2u + 1u] = v;
}

@compute @workgroup_size(64) fn cs_dust(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= u32(s.b.y)) { return; }
  var q = dust[i * 2u];
  let v = dust[i * 2u + 1u];
  // box units: follow the camera (so the field stays around it) and drift slowly
  var pos = q.xyz - s.camDelta.xyz / s.cam.w + v.xyz * s.a.y;
  pos = pos - floor(pos + 0.5);
  dust[i * 2u] = vec4f(pos, q.w);
}

// A small camera turn toward the live ISS, so the station is usually in view.
// Returns yaw (positive: ISS to the right) and pitch (positive: ISS above), in radians.
const DEG = Math.PI / 180;
const ZERO = { yaw: 0, pitch: 0 };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// aim: where in the frame the ISS should end up, in normalised device coordinates (default the centre), so the
// station can be steered into clear sky instead of behind the headline.
export function issBias({ camPos, camForward, camUp, issPos, fovDeg, aspect, weight, maxDeg, aim }) {
  const all = [...camPos, ...camForward, ...camUp, ...issPos, fovDeg, aspect, weight, maxDeg];
  if (!all.every(Number.isFinite) || !(weight > 0) || !(maxDeg > 0)) return ZERO;
  const to = sub(issPos, camPos);
  const dist = Math.hypot(...to);
  if (dist < 1e-9) return ZERO;
  const d = [to[0] / dist, to[1] / dist, to[2] / dist];
  // hidden behind the Earth (unit sphere at the origin): the segment camera -> ISS passes through it
  const s = Math.min(dist, Math.max(0, -dot(camPos, d)));
  const closest = Math.hypot(camPos[0] + d[0] * s, camPos[1] + d[1] * s, camPos[2] + d[2] * s);
  if (closest < 1 && Math.hypot(...issPos) > 1) return ZERO;
  const right = cross(camForward, camUp);
  const f = dot(d, camForward);
  const yaw = Math.atan2(dot(d, right), f);
  const pitch = Math.atan2(dot(d, camUp), f);
  // do not chase a station that is far outside the frame
  const halfV = (fovDeg * DEG) / 2;
  const halfH = Math.atan(Math.tan(halfV) * aspect);
  if (Math.hypot(yaw, pitch) > 2 * Math.max(halfV, halfH)) return ZERO;
  const ax = aim && Number.isFinite(aim.x) ? Math.atan(aim.x * Math.tan(halfH)) : 0;
  const ay = aim && Number.isFinite(aim.y) ? Math.atan(aim.y * Math.tan(halfV)) : 0;
  const dy = yaw - ax, dp = pitch - ay;
  const k = Math.min(1, (maxDeg * DEG) / Math.max(1e-12, weight * Math.hypot(dy, dp))) * weight;
  return { yaw: dy * k, pitch: dp * k };
}

// How far to swing the camera around Earth (about +Y, radians, positive = toward +x from +z) so the ISS
// moves into view. Fades to nothing when the station is on the far side of the planet.
export function azimuthBias({ camPos, issPos, weight, maxDeg }) {
  if (![...camPos, ...issPos, weight, maxDeg].every(Number.isFinite) || !(weight > 0) || !(maxDeg > 0)) return 0;
  let diff = Math.atan2(issPos[0], issPos[2]) - Math.atan2(camPos[0], camPos[2]);
  diff = Math.atan2(Math.sin(diff), Math.cos(diff)); // wrap to [-pi, pi]
  const x = Math.min(1, Math.max(0, (Math.abs(diff) - 100 * DEG) / (60 * DEG)));
  const far = 1 - x * x * (3 - 2 * x); // 1 up to 100 degrees away, 0 from 160
  return Math.sign(diff) * Math.min(Math.abs(diff) * weight, maxDeg * DEG) * far;
}

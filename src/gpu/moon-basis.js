// Orientation of the tidally locked Moon, as three world-space axes: object +z (lunar longitude 0) faces Earth,
// +y is north (world up made perpendicular to z), x = y cross z. Pure, so it can be tested without a GPU.
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export function moonBasis(moonPos) {
  const z = norm([-moonPos[0], -moonPos[1], -moonPos[2]]);
  let up = [0, 1, 0];
  let d = z[1];
  let y = [up[0] - z[0] * d, up[1] - z[1] * d, up[2] - z[2] * d];
  if (Math.hypot(...y) < 1e-6) { // Moon on the polar axis: any perpendicular will do
    up = [0, 0, 1];
    d = z[2];
    y = [up[0] - z[0] * d, up[1] - z[1] * d, up[2] - z[2] * d];
  }
  y = norm(y);
  return { x: cross(y, z), y, z };
}

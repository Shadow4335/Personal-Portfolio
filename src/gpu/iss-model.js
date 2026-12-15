// A simple International Space Station, as boxes and cylinders, in a unit where the truss is 1.0 long.
// Axes: x along the truss (the solar arrays spin about it), y up (away from Earth), z along the flight direction.
// A cylinder's axis is its local z; `size` is [diameter, diameter, length]. Pure data: no GPU imports.
//
// Euler rotation is applied as R = Rz * Ry * Rx (radians).

const box = (size, offset, material = 'hull', rotation = [0, 0, 0]) => ({ kind: 'box', size, offset, rotation, material });
const cyl = (size, offset, rotation = [0, 0, 0], material = 'hull') => ({ kind: 'cylinder', size, offset, rotation, material });

export function issParts() {
  const parts = [];
  // main truss, with a few struts and an antenna
  parts.push(box([0.98, 0.022, 0.022], [0, 0, 0]));
  parts.push(box([0.02, 0.07, 0.02], [0.2, 0.04, 0]));
  parts.push(box([0.02, 0.07, 0.02], [-0.2, 0.04, 0]));
  parts.push(box([0.012, 0.05, 0.012], [0.07, 0.05, -0.02]));
  // pressurised modules clustered at the centre: a long spine along the flight direction, a lab across it
  parts.push(cyl([0.042, 0.042, 0.34], [0, -0.04, 0.02]));
  parts.push(cyl([0.04, 0.04, 0.14], [-0.06, -0.04, 0.06], [0, Math.PI / 2, 0]));
  parts.push(cyl([0.036, 0.036, 0.12], [0.06, -0.04, -0.07], [0, Math.PI / 2, 0]));
  parts.push(cyl([0.034, 0.034, 0.1], [0, -0.04, 0.22]));
  parts.push(box([0.03, 0.03, 0.04], [0.04, -0.012, 0.1]));
  // radiators hang off the truss
  parts.push(box([0.07, 0.004, 0.1], [0.14, 0, 0.0], 'radiator'));
  parts.push(box([0.07, 0.004, 0.1], [-0.14, 0, 0.0], 'radiator'));
  // four wings of two blankets each, either side of a mast; they lie in the x-z plane and turn about the truss
  for (const x of [-0.45, -0.32, 0.32, 0.45]) {
    for (const z of [-0.18, 0.18]) parts.push(box([0.11, 0.004, 0.3], [x, 0, z], 'panel'));
    parts.push(box([0.01, 0.012, 0.06], [x, 0, 0])); // the mast joint
  }
  return parts;
}

// Half extents of a part's axis-aligned bounds after its rotation (world axes x, y, z).
export function partExtent(p) {
  const R = rotationMatrix(p.rotation);
  const h = [p.size[0] / 2, p.size[1] / 2, p.size[2] / 2];
  // a cylinder is bounded by its circle's bounding box, same as a box of the same size
  return [0, 1, 2].map((r) => Math.abs(R[r * 3]) * h[0] + Math.abs(R[r * 3 + 1]) * h[1] + Math.abs(R[r * 3 + 2]) * h[2]);
}

// Row-major 3x3 for R = Rz * Ry * Rx.
export function rotationMatrix([rx, ry, rz]) {
  const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
  return [
    cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx,
    sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx,
    -sy, cy * sx, cy * cx,
  ];
}

const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// The station's axes in world space: x along the truss (the orbit normal), y away from Earth, z the way it travels.
export function stationFrame(pos, normal) {
  const y = norm(pos);
  let x = cross(cross(y, normal), y); // the orbit normal made exactly perpendicular to y
  if (Math.hypot(x[0], x[1], x[2]) < 1e-9) x = cross(cross(y, [0, 1, 0]), y); // no usable normal: any perpendicular
  if (Math.hypot(x[0], x[1], x[2]) < 1e-9) x = cross(cross(y, [1, 0, 0]), y);
  x = norm(x);
  return { x, y, z: cross(x, y) };
}

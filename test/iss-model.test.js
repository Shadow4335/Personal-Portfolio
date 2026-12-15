import { test } from 'node:test';
import assert from 'node:assert/strict';
import { issParts, partExtent } from '../src/gpu/iss-model.js';

const parts = issParts();

test('the station has between 12 and 60 parts, each with finite positive sizes', () => {
  assert.ok(parts.length >= 12 && parts.length <= 60, `${parts.length} parts`);
  for (const p of parts) {
    assert.ok(['box', 'cylinder'].includes(p.kind));
    assert.ok(['hull', 'panel', 'radiator'].includes(p.material));
    for (const v of [...p.size, ...p.offset, ...p.rotation]) assert.ok(Number.isFinite(v));
    for (const v of p.size) assert.ok(v > 0);
  }
});

test('there are exactly eight solar panels: four wings of two blankets', () => {
  assert.equal(parts.filter((p) => p.material === 'panel').length, 8);
});

test('every part fits in a unit box centred on the origin, and the truss spans one unit', () => {
  let minX = Infinity, maxX = -Infinity;
  for (const p of parts) {
    const e = partExtent(p); // world-space half extents after rotation
    for (let a = 0; a < 3; a++) {
      assert.ok(p.offset[a] - e[a] >= -0.55 && p.offset[a] + e[a] <= 0.55, `part on axis ${a} leaves [-0.55, 0.55]`);
    }
    minX = Math.min(minX, p.offset[0] - e[0]);
    maxX = Math.max(maxX, p.offset[0] + e[0]);
  }
  const len = maxX - minX;
  assert.ok(len >= 0.95 && len <= 1.05, `length ${len}`);
});

test('the four wings sit symmetrically about the centre, two blankets each, either side of the mast', () => {
  const panels = parts.filter((p) => p.material === 'panel');
  const xs = [...new Set(panels.map((p) => Math.round(p.offset[0] * 1000)))].sort((a, b) => a - b);
  assert.equal(xs.length, 4);
  assert.equal(xs[0], -xs[3]);
  assert.equal(xs[1], -xs[2]);
  for (const x of xs) {
    const wing = panels.filter((p) => Math.round(p.offset[0] * 1000) === x);
    assert.equal(wing.length, 2);
    assert.ok(wing[0].offset[2] * wing[1].offset[2] < 0, 'blankets on opposite sides of the mast');
  }
});

import { stationFrame } from '../src/gpu/iss-model.js';
const dotp = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

test('station frame: y is up from Earth, x lies along the orbit normal, z is the direction of travel', () => {
  const pos = [0, 0, 1.065];
  const normal = [0, 1, 0]; // orbiting about +y: at +z, the motion is toward +x (right-hand rule: y cross z = x)
  const f = stationFrame(pos, normal);
  assert.ok(f.y.every((v, i) => Math.abs(v - [0, 0, 1][i]) < 1e-12));
  assert.ok(f.x.every((v, i) => Math.abs(v - [0, 1, 0][i]) < 1e-12));
  // z = x cross y must point along the motion: normal cross position direction
  const travel = [normal[1] * pos[2] - normal[2] * pos[1], normal[2] * pos[0] - normal[0] * pos[2], normal[0] * pos[1] - normal[1] * pos[0]];
  assert.ok(dotp(f.z, travel) > 0, 'z points the way the station is moving');
  for (const [a, b] of [[f.x, f.y], [f.y, f.z], [f.x, f.z]]) assert.ok(Math.abs(dotp(a, b)) < 1e-12);
});

test('station frame copes with a normal that is not exactly perpendicular, and with a degenerate one', () => {
  const f = stationFrame([0.3, 0.2, 1.0], [0.01, 1, 0.3]);
  assert.ok(Math.abs(dotp(f.x, f.y)) < 1e-9);
  const g = stationFrame([0, 0, 1.065], [0, 0, 1]); // normal parallel to the position: no valid orbit, must stay finite
  assert.ok([...g.x, ...g.y, ...g.z].every(Number.isFinite));
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moonBasis } from '../src/gpu/moon-basis.js';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(...a);
const MOON = [40.1, 21.3, -33.7];

test('the Moon basis is orthonormal and right-handed', () => {
  const { x, y, z } = moonBasis(MOON);
  for (const v of [x, y, z]) assert.ok(Math.abs(len(v) - 1) < 1e-9);
  assert.ok(Math.abs(dot(x, y)) < 1e-9 && Math.abs(dot(y, z)) < 1e-9 && Math.abs(dot(x, z)) < 1e-9);
  // x cross y = z
  const c = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
  assert.ok(c.every((v, i) => Math.abs(v - z[i]) < 1e-9));
});

test('lunar longitude 0 (object +z) faces Earth, north stays in the upper hemisphere', () => {
  const { y, z } = moonBasis(MOON);
  const toEarth = MOON.map((v) => -v / len(MOON));
  assert.ok(z.every((v, i) => Math.abs(v - toEarth[i]) < 1e-9));
  assert.ok(y[1] > 0);
});

test('a Moon straight above or below Earth still gets a valid orthonormal basis', () => {
  for (const p of [[0, 59, 0], [0, -59, 0]]) {
    const { x, y, z } = moonBasis(p);
    assert.ok([...x, ...y, ...z].every(Number.isFinite), `${p}`);
    for (const v of [x, y, z]) assert.ok(Math.abs(len(v) - 1) < 1e-9, `${p} length`);
    assert.ok(Math.abs(dot(y, z)) < 1e-9, `${p} perpendicular`);
  }
});

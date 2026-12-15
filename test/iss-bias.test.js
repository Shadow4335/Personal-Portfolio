import { test } from 'node:test';
import assert from 'node:assert/strict';
import { issBias } from '../src/iss-bias.js';

const DEG = Math.PI / 180;
const base = { camPos: [0, 0, 5], camForward: [0, 0, -1], camUp: [0, 1, 0], fovDeg: 50, aspect: 1.6, weight: 1, maxDeg: 12 };
// a point `dist` away from the camera, `deg` to the right of straight ahead
const right = (deg, dist = 3) => [Math.sin(deg * DEG) * dist, 0, 5 - Math.cos(deg * DEG) * dist];

test('weight 0 gives no bias', () => {
  assert.deepEqual(issBias({ ...base, issPos: right(20), weight: 0 }), { yaw: 0, pitch: 0 });
});

test('an ISS straight ahead needs no bias', () => {
  const b = issBias({ ...base, issPos: right(0) });
  assert.ok(Math.abs(b.yaw) < 1e-9 && Math.abs(b.pitch) < 1e-9);
});

test('an ISS to the right yaws right, clamped to maxDeg', () => {
  const b = issBias({ ...base, issPos: right(20) });
  assert.ok(b.yaw > 0 && Math.abs(b.pitch) < 1e-9);
  assert.ok(Math.abs(b.yaw - 12 * DEG) < 1e-9, `yaw=${b.yaw / DEG}`);
});

test('a small offset is passed through, scaled by weight', () => {
  const b = issBias({ ...base, issPos: right(8), weight: 0.5 });
  assert.ok(Math.abs(b.yaw - 4 * DEG) < 1e-6, `yaw=${b.yaw / DEG}`);
});

test('the bias magnitude never exceeds maxDeg', () => {
  for (const [x, y] of [[20, 0], [10, 10], [25, 25]]) {
    const p = [Math.sin(x * DEG) * 3, Math.sin(y * DEG) * 3, 5 - 3 * Math.cos(x * DEG)];
    const b = issBias({ ...base, issPos: p });
    assert.ok(Math.hypot(b.yaw, b.pitch) <= 12 * DEG + 1e-9);
  }
});

test('an ISS hidden behind the Earth gives no bias', () => {
  assert.deepEqual(issBias({ ...base, issPos: [0.5, 0, -1] }), { yaw: 0, pitch: 0 });
});

test('an ISS far outside the view gives no bias, and so do bad inputs', () => {
  assert.deepEqual(issBias({ ...base, camPos: [0, 0, 5], issPos: [3, 0, 5.2] }), { yaw: 0, pitch: 0 });
  assert.deepEqual(issBias({ ...base, issPos: [NaN, 0, 0] }), { yaw: 0, pitch: 0 });
});

import { azimuthBias } from '../src/iss-bias.js';

// a point at azimuth `deg` (0 = +z, positive turns toward +x), radius r
const az = (deg, r = 1.065) => [Math.sin(deg * DEG) * r, 0.2, Math.cos(deg * DEG) * r];
const cam = { camPos: [0, 0, 6.6], issPos: az(10), weight: 1, maxDeg: 15 };

test('azimuth bias turns the camera toward the ISS around Earth, within maxDeg', () => {
  assert.ok(Math.abs(azimuthBias({ ...cam, issPos: az(10) }) - 10 * DEG) < 1e-9);
  assert.ok(Math.abs(azimuthBias({ ...cam, issPos: az(-10) } ) + 10 * DEG) < 1e-9);
  assert.ok(Math.abs(azimuthBias({ ...cam, issPos: az(40) }) - 15 * DEG) < 1e-9);
});

test('azimuth bias is scaled by weight and fades to zero when the ISS is on the far side', () => {
  assert.ok(Math.abs(azimuthBias({ ...cam, weight: 0.5 }) - 5 * DEG) < 1e-9);
  assert.equal(azimuthBias({ ...cam, issPos: az(180) }), 0);
  assert.equal(azimuthBias({ ...cam, issPos: az(170) }), 0);
  assert.ok(azimuthBias({ ...cam, issPos: az(130) }) > 0 && azimuthBias({ ...cam, issPos: az(130) }) < 15 * DEG);
});

test('azimuth bias ignores bad input and zero weight', () => {
  assert.equal(azimuthBias({ ...cam, weight: 0 }), 0);
  assert.equal(azimuthBias({ ...cam, issPos: [NaN, 0, 1] }), 0);
});

test('aim moves the point the ISS is steered toward, off the centre of the frame', () => {
  const halfH = Math.atan(Math.tan((50 * DEG) / 2) * 1.6);
  const aimX = 0.5;
  const target = Math.atan(aimX * Math.tan(halfH));
  const b = issBias({ ...base, issPos: right(15), aim: { x: aimX, y: 0 } });
  // the ISS is 15 degrees right of the view axis; it should end up half way to the right edge (about 20 degrees),
  // so the camera turns the other way by the difference
  assert.ok(Math.abs(b.yaw - (15 * DEG - target)) < 1e-6, `yaw=${b.yaw / DEG}`);
  assert.ok(b.yaw < 0);
  const none = issBias({ ...base, issPos: right(8) });
  assert.ok(Math.abs(none.yaw - 8 * DEG) < 1e-6);
});

test('aim of zero (or none) behaves exactly like no aim', () => {
  const a = issBias({ ...base, issPos: right(5), aim: { x: 0, y: 0 } });
  const b = issBias({ ...base, issPos: right(5) });
  assert.deepEqual(a, b);
});

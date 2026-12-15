import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extrapolateIss, ISS_RATE } from '../src/gpu/orbit.js';
import { packCamera, viewProjection } from '../src/gpu/camera-state.js';
import { issLengthWorld, ISS_TRUE_LEN } from '../src/gpu/iss-scale.js';
import { stageWeights } from '../src/gpu/stage.js';

const near = (a, b, e = 1e-6) => assert.ok(a.every((v, i) => Math.abs(v - b[i]) < e), `${a} vs ${b}`);
const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

test('ISS extrapolation: zero time returns the sample, length is preserved', () => {
  near(extrapolateIss([1, 0, 0], [0, 1, 0], 0), [1, 0, 0]);
  for (const dt of [1, 17, 63, 120]) {
    const p = extrapolateIss([0.6, 0.8, 0], [0, 0, 1], dt);
    assert.ok(Math.abs(Math.hypot(...p) - 1) < 1e-9, `dt=${dt}`);
  }
});

test('ISS extrapolation: a quarter period turns +x about +y into -z', () => {
  // the rate is per second; clamp is 120 s, so check the rotation with the rate itself
  near(extrapolateIss([1, 0, 0], [0, 1, 0], 100), [Math.cos(ISS_RATE * 100), 0, -Math.sin(ISS_RATE * 100)]);
  assert.ok(Math.abs(ISS_RATE - (2 * Math.PI) / 5561) < 1e-12);
});

test('ISS extrapolation: dt is clamped to [0, 120] and bad input is ignored', () => {
  near(extrapolateIss([1, 0, 0], [0, 1, 0], 500), extrapolateIss([1, 0, 0], [0, 1, 0], 120));
  near(extrapolateIss([1, 0, 0], [0, 1, 0], -5), [1, 0, 0]);
  near(extrapolateIss([1, 0, 0], [0, 1, 0], NaN), [1, 0, 0]);
});

test('packCamera lays out view, projection, position and a pad float', () => {
  const proj = I.slice(); proj[8] = 0.3; // lens shift element
  const out = packCamera(I, proj, [1, 2, 3]);
  assert.equal(out.length, 36);
  assert.ok(out instanceof Float32Array);
  near(Array.from(out.slice(0, 16)), I);
  assert.ok(Math.abs(out[24] - 0.3) < 1e-6);
  near(Array.from(out.slice(32, 35)), [1, 2, 3]);
  assert.equal(out[35], 0);
});

test('viewProjection multiplies projection by view, column-major', () => {
  const view = I.slice(); view[14] = -5;
  const proj = I.slice(); proj[0] = 2; proj[5] = 2;
  const vp = viewProjection(view, proj);
  assert.equal(vp.length, 16);
  near(Array.from(vp), [2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1, 0, 0, 0, -5, 1]);
});

test('issLengthWorld gives the requested pixel length and respects clamps', () => {
  const o = { dist: 1, fovDeg: 50, viewportPx: 800, targetPx: 48, minLen: 1e-5, maxLen: 1 };
  const expect = 2 * Math.tan((25 * Math.PI) / 180) * (48 / 800);
  assert.ok(Math.abs(issLengthWorld(o) - expect) < 1e-9);
  assert.ok(issLengthWorld({ ...o, dist: 2 }) > issLengthWorld(o));
  assert.equal(issLengthWorld({ ...o, maxLen: 0.01 }), 0.01);
  assert.equal(issLengthWorld({ ...o, dist: 1e-9 }), 1e-5);
  assert.equal(issLengthWorld({ ...o, dist: NaN }), 1e-5);
  assert.ok(Math.abs(ISS_TRUE_LEN - 109 / 6371000) < 1e-15);
});

test('stage weights follow the journey and stay in [0, 1]', () => {
  const at = (t) => stageWeights(t);
  assert.deepEqual(at(0), { dust: 1, sparkle: 1, trail: 1, iss: 1 });
  assert.equal(at(1).dust, 1);
  assert.equal(at(1.3).iss, 1);
  assert.equal(at(2.2).iss, 0);
  assert.equal(at(2.2).trail, 0);
  assert.equal(at(2).sparkle, 1);
  assert.equal(at(3).dust, 0);
  assert.equal(at(3.5).sparkle, 0);
  for (const t of [4, 5]) assert.deepEqual(at(t), { dust: 0, sparkle: 0, trail: 0, iss: 0 });
  for (let t = -1; t <= 6; t += 0.1) for (const v of Object.values(at(t))) assert.ok(v >= 0 && v <= 1, `t=${t}`);
  assert.deepEqual(at(NaN), { dust: 0, sparkle: 0, trail: 0, iss: 0 });
});

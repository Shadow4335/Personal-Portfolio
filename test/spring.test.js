import { test } from 'node:test';
import assert from 'node:assert/strict';
import { springStep } from '../src/spring.js';

const run = (s, target, dt, n, omega = 6) => { for (let i = 0; i < n; i++) springStep(s, target, dt, omega); return s; };

test('a unit step converges to the target within 1e-3 after two seconds', () => {
  const s = run({ x: 0, v: 0 }, 1, 0.01, 200);
  assert.ok(Math.abs(s.x - 1) < 1e-3, `x=${s.x}`);
});

test('a step input from rest never overshoots', () => {
  const s = { x: 0, v: 0 };
  let max = 0;
  for (let i = 0; i < 400; i++) { springStep(s, 1, 0.016, 6); max = Math.max(max, s.x); }
  assert.ok(max <= 1 + 1e-12, `max=${max}`);
});

test('one big step equals many small ones (exact solution)', () => {
  const a = run({ x: 0, v: 0 }, 1, 0.1, 1);
  const b = run({ x: 0, v: 0 }, 1, 0.01, 10);
  assert.ok(Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.v - b.v) < 1e-6);
});

test('a non-finite or negative dt changes nothing', () => {
  for (const dt of [NaN, -1, 0, Infinity]) {
    const s = { x: 0.3, v: 0.2 };
    springStep(s, 1, dt, 6);
    assert.deepEqual(s, { x: 0.3, v: 0.2 }, `dt=${dt}`);
  }
});

test('a huge dt is clamped to 0.1 s', () => {
  const a = run({ x: 0, v: 0 }, 1, 5, 1);
  const b = run({ x: 0, v: 0 }, 1, 0.1, 1);
  assert.ok(Math.abs(a.x - b.x) < 1e-12);
});

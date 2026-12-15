import { test } from 'node:test';
import assert from 'node:assert/strict';
import { viewportSize } from '../src/viewport.js';

test('uses the canvas size when it has one', () => {
  assert.deepEqual(viewportSize(800, 600, 1000, 700), { w: 800, h: 600 });
});

test('falls back to the window when the canvas reports 0', () => {
  assert.deepEqual(viewportSize(0, 0, 1000, 700), { w: 1000, h: 700 });
});

test('a minimised window (everything 0) never yields a 0 or non-finite size', () => {
  const s = viewportSize(0, 0, 0, 0);
  assert.deepEqual(s, { w: 1, h: 1 });
  for (const bad of [NaN, undefined, -5]) {
    const r = viewportSize(bad, bad, bad, bad);
    assert.ok(r.w >= 1 && r.h >= 1 && Number.isFinite(r.w) && Number.isFinite(r.h));
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { TEXTURES, TEX_BASE, TOTAL_BUDGET_BYTES, texturePlan, mipSizes } from '../src/gpu/manifest.js';

const pub = (f) => fileURLToPath(new URL(`../public/tex/${f}`, import.meta.url));

test('the high plan names seven web-served WebP files', () => {
  const plan = texturePlan('high');
  assert.equal(plan.length, 7);
  for (const p of plan) assert.ok(p.url.startsWith(TEX_BASE) && p.url.endsWith('.webp'), p.url);
});

test('every low size is no larger than its high size', () => {
  for (const [key, t] of Object.entries(TEXTURES)) {
    assert.ok(t.low[0] <= t.high[0] && t.low[1] <= t.high[1], key);
  }
});

test('colour maps are sRGB and data maps are not', () => {
  assert.equal(TEXTURES.earthColor.srgb, true);
  assert.equal(TEXTURES.moonColor.srgb, true);
  for (const k of ['earthSpec', 'earthNormal', 'earthClouds', 'moonHeight']) assert.equal(TEXTURES[k].srgb, false, k);
});

test('every planned file exists and the total stays inside the budget', () => {
  let total = 0;
  for (const t of Object.values(TEXTURES)) {
    assert.ok(existsSync(pub(t.file)), t.file);
    total += statSync(pub(t.file)).size;
  }
  assert.ok(total <= TOTAL_BUDGET_BYTES, `total ${total} bytes`);
});

test('mipSizes halves each side down to 1x1, never below 1', () => {
  assert.deepEqual(mipSizes(8, 4), [[8, 4], [4, 2], [2, 1], [1, 1]]);
  assert.deepEqual(mipSizes(1, 1), [[1, 1]]);
  assert.deepEqual(mipSizes(5, 3), [[5, 3], [2, 1], [1, 1]]);
  assert.equal(mipSizes(8192, 4096).length, 14);
});

test('mipSizes rejects sizes that are not positive integers', () => {
  for (const [w, h] of [[0, 4], [4, 0], [-2, 2], [2.5, 2], [NaN, 2]]) assert.throws(() => mipSizes(w, h), RangeError, `${w}x${h}`);
});

test('the real cloud layer and the Moon maps are fine enough for close-up views', () => {
  assert.deepEqual(TEXTURES.earthClouds.high, [4096, 2048]);
  assert.deepEqual(TEXTURES.moonColor.high, [4096, 2048]);
  assert.deepEqual(TEXTURES.moonHeight.high, [2048, 1024]);
});

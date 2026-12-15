import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emitPlan, dustBoxSize, PARTICLE_COUNTS } from '../src/gpu/particle-math.js';

test('emission keeps the ring buffer full: about count/life particles per second', () => {
  let s = { head: 0, carry: 0 };
  let total = 0;
  for (let i = 0; i < 60; i++) { const p = emitPlan(s, 1 / 60, 2048, 8); total += p.count; s = p.next; }
  assert.ok(Math.abs(total - 256) <= 1, `emitted ${total} in one second`);
});

test('the head advances by exactly what was emitted and wraps around the buffer', () => {
  let s = { head: 2040, carry: 0 };
  const p = emitPlan(s, 0.05, 2048, 8); // 12.8 -> 12
  assert.equal(p.start, 2040);
  assert.equal(p.count, 12);
  assert.equal(p.next.head, (2040 + 12) % 2048);
});

test('a long frame (hidden tab) is clamped to 0.1 s and never emits more than the buffer holds', () => {
  const p = emitPlan({ head: 0, carry: 0 }, 30, 512, 1);
  assert.ok(p.count <= 51 + 1, `count ${p.count}`);
  const q = emitPlan({ head: 0, carry: 0 }, 0.1, 64, 0.01);
  assert.ok(q.count <= 64);
});

test('bad dt or life emits nothing and keeps state', () => {
  for (const dt of [NaN, -1, 0, Infinity]) {
    const p = emitPlan({ head: 5, carry: 0.5 }, dt, 100, 8);
    assert.equal(p.count, 0);
    assert.deepEqual(p.next, { head: 5, carry: 0.5 });
  }
  assert.equal(emitPlan({ head: 0, carry: 0 }, 0.016, 100, 0).count, 0);
});

test('dust box follows altitude within fixed bounds', () => {
  assert.equal(dustBoxSize(1.0), 0.35);
  assert.equal(dustBoxSize(NaN), 0.35);
  assert.ok(dustBoxSize(3) > dustBoxSize(1.2));
  assert.equal(dustBoxSize(1e6), 30);
});

test('particle counts match the plan for both quality tiers', () => {
  assert.deepEqual(PARTICLE_COUNTS.high, { trail: 2048, dust: 40000, sparkle: 6000 });
  assert.deepEqual(PARTICLE_COUNTS.low, { trail: 512, dust: 10000, sparkle: 1500 });
});

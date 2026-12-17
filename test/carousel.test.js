import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardPose } from '../src/carousel.js';

test('the front card sits flat, clear and with its layers fully lifted', () => {
  assert.deepEqual(cardPose(0), { x: 0, z: 0, ry: 0, veil: 0, blur: 0, lift: 1 });
});

test('a neighbour sits far back, turned toward the centre, dimmed and soft', () => {
  const p = cardPose(1);
  assert.ok(p.z <= -420, `z ${p.z}`);
  assert.ok(p.ry < -30 && p.x < 0, 'a card on the right turns and tucks inward');
  assert.ok(p.veil > 0.4 && p.veil < 0.8);
  assert.ok(p.blur > 0);
  assert.equal(p.lift, 0);
});

test('left and right mirror each other', () => {
  const l = cardPose(-0.7), r = cardPose(0.7);
  assert.equal(l.x, -r.x);
  assert.equal(l.ry, -r.ry);
  assert.equal(l.z, r.z);
});

test('cards further than two places away stop moving back', () => {
  assert.deepEqual(cardPose(9), cardPose(2));
});

// a CSS filter or veil over a card whose layers are still lifted would flatten them and make them jump
test('nothing is blurred or veiled while the layers are lifted', () => {
  for (let a = 0; a <= 2; a += 0.05) {
    const p = cardPose(a);
    if (p.lift > 0) assert.ok(p.blur === 0 && p.veil === 0, `a=${a}`);
  }
});

test('a missing measurement is treated as centred', () => {
  assert.deepEqual(cardPose(NaN), cardPose(0));
});

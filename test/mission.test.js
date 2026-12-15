import { test } from 'node:test';
import assert from 'node:assert/strict';
import { T, MARKS, STAGES, altKm, fmtAlt, layoutY } from '../src/film.js';

test('altitude only ever goes up, and hits the marks', () => {
  let a = -1;
  for (let t = 0; t <= T.end + 1e-9; t += 0.05) {
    const km = altKm(t);
    assert.ok(Number.isFinite(km) && km >= a, `t=${t.toFixed(2)}`);
    a = km;
  }
  assert.equal(altKm(T.burn), 0); // on the pad until ignition
  assert.equal(altKm(4.7), 100); // Kármán line exactly when its tick passes
  assert.equal(altKm(T.light), 384400); // at the Moon as the stars gather
});

test('stages are in order inside the film', () => {
  assert.ok(STAGES.every(([at], i) => at > T.burn && at < T.light && (i === 0 || at > STAGES[i - 1][0])));
});

test('marks ascend', () => {
  assert.ok(MARKS.every(([km], i) => i === 0 || km > MARKS[i - 1][0]));
});

test('altitude readout switches from metres to kilometres', () => {
  assert.equal(fmtAlt(0), '0 M');
  assert.equal(fmtAlt(0.5), '500 M');
  assert.equal(fmtAlt(11), '11.0 KM');
  assert.equal(fmtAlt(408), '408 KM');
  assert.equal(fmtAlt(384400), '384,400 KM');
});

test('on any viewport height the altitude scale and launch point sit above the bottom corner notes', () => {
  for (const [h, narrow] of [[390, false], [650, false], [900, false], [844, true], [568, true]]) {
    const { bot, scaleY0, launchY } = layoutY(h, narrow);
    assert.ok(scaleY0 <= bot - 36, `scale h=${h}`);
    assert.ok(launchY <= bot - 40, `launch h=${h}`);
  }
});

test('altitude holds at the ISS until the translunar burn, and reaches the Moon when the ember does', () => {
  const burn = STAGES[3][0];
  assert.equal(altKm(burn), 408);
  assert.ok(altKm(burn + 0.5) > 408);
  assert.equal(altKm(T.light - 0.3), 384400);
});

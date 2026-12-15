// GPU particles on the WebGPU canvas: the station's wake, dust that streaks as you scroll, and twinkling sparkle.
// Compute kernels advance the trail and the dust; sparkle is stateless. All of it sleeps (no dispatches, no draws)
// once the journey leaves the stages that show it.
import { compute, draw, storage } from 'vgpu';
import simShader from './particles-sim.wgsl';
import renderShader from './particles.wgsl';
import { PARTICLE_COUNTS, emitPlan, dustBoxSize } from './particle-math.js';
import { stageWeights } from './stage.js';

const TRAIL_LIFE = 8;      // seconds a trail ember glows; the Earth's spin carries the station fast, so this is long enough
const WG = 64;
const DEAD = 1e9;

const rnd = (seed) => { // small deterministic generator, so the first frame is the same every load
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
};

export function createParticles(gpu, surf, quality) {
  const counts = PARTICLE_COUNTS[quality === 'high' ? 'high' : 'low'];
  const r = rnd(7);
  const trailInit = new Float32Array(counts.trail * 8);
  const trailDead = () => { for (let i = 0; i < counts.trail; i++) { trailInit.set([0, 0, 0, DEAD, 0, 0, 0, trailInit[i * 8 + 7] || r()], i * 8); } };
  trailDead();
  const dustInit = new Float32Array(counts.dust * 8);
  for (let i = 0; i < counts.dust; i++) {
    dustInit.set([r() - 0.5, r() - 0.5, r() - 0.5, r(), (r() - 0.5) * 0.04, (r() - 0.5) * 0.04, (r() - 0.5) * 0.04, 0], i * 8);
  }
  const trailBuf = storage(gpu, trailInit.byteLength);
  const dustBuf = storage(gpu, dustInit.byteLength);
  trailBuf.write(trailInit);
  dustBuf.write(dustInit);

  const simBase = { cam: [0, 0, 0, 1], camDelta: [0, 0, 0, 0], a: [0, 0, 0, 0], b: [counts.trail, counts.dust, TRAIL_LIFE, 0], iss: [0, 0, 0, 0] };
  const simTrail = compute(gpu, simShader, { entry: 'cs_trail', set: { s: simBase, trail: trailBuf, dust: dustBuf } });
  const simDust = compute(gpu, simShader, { entry: 'cs_dust', set: { s: simBase, trail: trailBuf, dust: dustBuf } });

  const renderBase = {
    cam: [0, 0, 0, 1], camVel: [0, 0, 0, 0], vp: [1, 1, 0, 1.4], amt: [0, 0, 0, TRAIL_LIFE], sky: [60, 0.27, 0, 0], moon: [0, 0, 0, 0],
  };
  const mk = (vertex, fragment, instances, extra = {}) => draw(gpu, {
    shader: renderShader, entry: { vertex, fragment }, vertices: 6, instances, blend: 'premultiplied', ...extra,
    set: { camera: { view: new Float32Array(16), proj: new Float32Array(16), pos: [0, 0, 0, 0] }, u: renderBase, trail: trailBuf, dust: dustBuf },
  });
  const trailDraw = mk('vs_trail', 'fs_point', counts.trail, { depth: { write: false } });
  const dustDraw = mk('vs_dust', 'fs_streak', counts.dust, { depth: { write: false } });
  const sparkleDraw = mk('vs_sparkle', 'fs_point', counts.sparkle, { depth: false });

  // reused every frame: the hot path builds no new arrays or objects
  const simU = { cam: [0, 0, 0, 1], camDelta: [0, 0, 0, 0], a: [0, 0, 0, 0], b: [counts.trail, counts.dust, TRAIL_LIFE, 0], iss: [0, 0, 0, 0] };
  const simSet = { s: simU };
  const renderU = { cam: [0, 0, 0, 1], camVel: [0, 0, 0, 0], vp: [1, 1, 0, 1.4], amt: [0, 0, 0, TRAIL_LIFE], sky: [60, 0.27, 0, 0], moon: [0, 0, 0, 0] };
  const renderSet = { camera: { view: null, proj: null, pos: [0, 0, 0, 0] }, u: renderU };
  const prevCam = [0, 0, 0]; let havePrev = false;
  let prevTime = null, plan = { head: 0, carry: 0 }, trailActive = false;
  const amounts = { dust: 0, trail: 0, sparkle: 0 };
  const dust = { box: 1, vel: [0, 0, 0], streak: 0.04 };
  let ready = false;

  return {
    // runs inside the frame, before the render pass: advances the simulations
    update(f, st) {
      const w = stageWeights(st.t);
      amounts.dust = w.dust;
      amounts.trail = st.issLive ? w.trail * st.issAmt : 0;
      amounts.sparkle = w.sparkle;
      const c = st.camera;
      const dt = prevTime === null ? 0 : Math.min(0.1, Math.max(0, st.time - prevTime));
      const dx = havePrev ? c[32] - prevCam[0] : 0, dy = havePrev ? c[33] - prevCam[1] : 0, dz = havePrev ? c[34] - prevCam[2] : 0;
      prevTime = st.time; prevCam[0] = c[32]; prevCam[1] = c[33]; prevCam[2] = c[34]; havePrev = true;
      const box = dustBoxSize(Math.hypot(c[32], c[33], c[34]));
      const speed = dt > 0 ? Math.hypot(dx, dy, dz) / dt : 0;
      const streak = 0.04 + 0.06 * Math.min(1, st.velocity / 45);
      const k = dt > 0 ? Math.min(1, (0.45 * box) / Math.max(1e-9, speed * streak)) / dt : 0; // cap streak at 45% of the box
      dust.box = box; dust.streak = streak; dust.vel[0] = dx * k; dust.vel[1] = dy * k; dust.vel[2] = dz * k;
      const sc = simU.cam, sd = simU.camDelta;
      sc[0] = c[32]; sc[1] = c[33]; sc[2] = c[34]; sc[3] = box;
      sd[0] = dx; sd[1] = dy; sd[2] = dz;
      ready = true;

      const runDust = amounts.dust > 0.002 && dt > 0;
      const runTrail = amounts.trail > 0.002 && dt > 0;
      if (runTrail && !trailActive) { trailDead(); trailBuf.write(trailInit); }
      trailActive = runTrail;
      if (!runDust && !runTrail) return;
      const e = emitPlan(plan, dt, counts.trail, TRAIL_LIFE);
      plan = e.next;
      const a = simU.a; a[0] = st.time; a[1] = dt; a[2] = e.start; a[3] = runTrail ? e.count : 0;
      simU.iss[0] = st.issPos[0]; simU.iss[1] = st.issPos[1]; simU.iss[2] = st.issPos[2];
      f.computePass((pass) => {
        if (runTrail) { simTrail.set(simSet); pass.dispatch(simTrail, Math.ceil(counts.trail / WG)); }
        if (runDust) { simDust.set(simSet); pass.dispatch(simDust, Math.ceil(counts.dust / WG)); }
      });
    },
    draw(pass, st) {
      if (!ready || (amounts.dust < 0.002 && amounts.trail < 0.002 && amounts.sparkle < 0.002)) return;
      const c = st.camera;
      renderSet.camera.view = c.subarray(0, 16); renderSet.camera.proj = c.subarray(16, 32);
      const p = renderSet.camera.pos; p[0] = c[32]; p[1] = c[33]; p[2] = c[34];
      const u = renderU;
      u.cam[0] = simU.cam[0]; u.cam[1] = simU.cam[1]; u.cam[2] = simU.cam[2]; u.cam[3] = simU.cam[3];
      u.camVel[0] = dust.vel[0]; u.camVel[1] = dust.vel[1]; u.camVel[2] = dust.vel[2]; u.camVel[3] = dust.streak;
      u.vp[0] = st.width; u.vp[1] = st.height; u.vp[2] = st.time; u.vp[3] = 1.4;
      u.amt[0] = amounts.dust; u.amt[1] = amounts.trail; u.amt[2] = amounts.sparkle; u.amt[3] = TRAIL_LIFE;
      u.sky[0] = Math.max(10, st.far * 0.985); u.sky[1] = st.moonRadius;
      u.moon[0] = st.moonPos[0]; u.moon[1] = st.moonPos[1]; u.moon[2] = st.moonPos[2];
      if (amounts.sparkle > 0.002) { sparkleDraw.set(renderSet); pass.draw(sparkleDraw); }
      if (amounts.dust > 0.002) { dustDraw.set(renderSet); pass.draw(dustDraw); }
      if (amounts.trail > 0.002) { trailDraw.set(renderSet); pass.draw(trailDraw); }
    },
    dispose() {
      for (const d of [trailDraw, dustDraw, sparkleDraw]) { try { d.dispose?.(); } catch { /* gone */ } }
      for (const c of [simTrail, simDust]) { try { c.dispose(); } catch { /* gone */ } }
    },
  };
}

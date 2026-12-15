// The ISS on the WebGPU canvas: a modelled station sized to about 48 CSS px, its orbit ring, and a glow marker
// for when it is too far to read as a model.
import { draw } from 'vgpu';
import issShader from './iss.wgsl';
import orbitShader from './orbit.wgsl';
import { issParts, rotationMatrix, stationFrame } from './iss-model.js';
import { issLengthWorld, ISS_TRUE_LEN } from './iss-scale.js';
import { stageWeights } from './stage.js';

const ISS_R = 1.065;
const TARGET_PX = 48;
const MAX_LEN = 0.04;
const MATERIAL = { hull: 0, panel: 1, radiator: 2 };

const camSet = (c) => ({ view: c.subarray(0, 16), proj: c.subarray(16, 32), pos: [c[32], c[33], c[34], 0] });
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function createIss(gpu, surf) {
  const parts = issParts().map((p) => {
    const r = rotationMatrix(p.rotation);
    return {
      pos: [...p.offset, p.kind === 'cylinder' ? 1 : 0],
      size: [...p.size, MATERIAL[p.material]],
      r0: [r[0], r[1], r[2], 0], r1: [r[3], r[4], r[5], 0], r2: [r[6], r[7], r[8], 0],
    };
  });
  const model = draw(gpu, { shader: issShader, vertices: 144, instances: parts.length, cull: 'none', depth: { write: true } });
  const blank = { pos: [0, 0, 0, 0], size: [1, 1, 1, 0], r0: [1, 0, 0, 0], r1: [0, 1, 0, 0], r2: [0, 0, 1, 0] };
  const table = Array.from({ length: 64 }, (_, i) => parts[i] || blank); // the uniform array has a fixed length
  const staticFields = { center: [0, 0, 0, 1], ax: [1, 0, 0, 0], ay: [0, 1, 0, 0], az: [0, 0, 1, 0], sun: [0, 1, 0, 0], params: [1, 0, 0, 0] };
  model.set({ iss: { ...staticFields, parts: table } });
  const ring = draw(gpu, { shader: orbitShader, entry: { vertex: 'vs_ring', fragment: 'fs_ring' }, topology: 'line-strip', vertices: 361, blend: 'premultiplied', depth: { write: false } });
  const glow = draw(gpu, { shader: orbitShader, entry: { vertex: 'vs_glow', fragment: 'fs_glow' }, vertices: 6, blend: 'premultiplied', depth: { write: false } });

  return {
    draw(pass, st) {
      if (!st.issLive) return;
      const cam = camSet(st.camera);
      const weights = stageWeights(st.t);
      const orbit = {
        iss: [st.issPos[0], st.issPos[1], st.issPos[2], ISS_R],
        normal: [st.issNormal[0], st.issNormal[1], st.issNormal[2], 0],
        viewport: [st.width, st.height, 0, 0],
      };
      if (st.ringAmt > 0.002) {
        ring.set({ camera: cam, o: { ...orbit, params: [st.ringAmt, 0, st.time, 0] } });
        pass.draw(ring);
      }
      const dist = Math.hypot(st.issPos[0] - st.camera[32], st.issPos[1] - st.camera[33], st.issPos[2] - st.camera[34]);
      const len = issLengthWorld({ dist, fovDeg: st.fovDeg, viewportPx: st.height, targetPx: TARGET_PX, minLen: ISS_TRUE_LEN, maxLen: MAX_LEN });
      const px = (len / dist / (2 * Math.tan((st.fovDeg * Math.PI) / 360))) * st.height;
      const amt = st.issAmt * weights.iss;
      if (amt > 0.002) {
        const f = stationFrame(st.issPos, st.issNormal);
        const sunM = [dot(st.sun, f.x), dot(st.sun, f.y), dot(st.sun, f.z)];
        model.set({
          camera: cam,
          iss: {
            parts: table,
            center: [st.issPos[0], st.issPos[1], st.issPos[2], len],
            ax: [...f.x, 0], ay: [...f.y, 0], az: [...f.z, 0],
            sun: [...sunM, Math.atan2(sunM[2], sunM[1])],
            params: [st.exposure, amt, 0, 0],
          },
        });
        pass.draw(model);
      }
      // the marker takes over when the model shrinks below a few pixels, and fades out as the model grows
      const glowAmt = st.issAmt * (1 - smooth(8, 30, px));
      if (glowAmt > 0.002) {
        glow.set({ camera: cam, o: { ...orbit, params: [0, glowAmt, st.time, 22] } });
        pass.draw(glow);
      }
    },
    dispose() {},
  };
}

// The WebGPU layer: real Earth, atmosphere, Moon and ISS drawn on a second transparent canvas that sits over the
// WebGL canvas and shares its camera. Everything here is progressive enhancement: any failure leaves the WebGL
// scene exactly as it was. createGpuLayer never rejects; it resolves null when the layer cannot run.
import { init, surface, frame } from 'vgpu';
import { loadTextures } from './textures.js';
import { createEarth } from './earth.js';
import { createMoon } from './moon.js';
import { createIss } from './iss.js';
import { createParticles } from './particles.js';

const READY_TIMEOUT_MS = 20000;
const FADE_MS = 700; // matches the .space-gpu opacity transition

export async function createGpuLayer({ canvas, scene, quality, reducedMotion }) {
  if (reducedMotion || !('gpu' in navigator) || !scene || !scene.getFrameState) return null;
  let gpu = null, surf = null, off = null, disposed = false, active = false;
  const timers = [];
  const layers = []; // each: { draw(pass, state), dispose() }

  function teardown() {
    if (disposed) return;
    disposed = true;
    active = false;
    timers.forEach(clearTimeout);
    if (off) off();
    canvas.classList.remove('is-on');
    scene.setGpuBodies(false);
    for (const l of layers) { try { l.dispose(); } catch { /* already gone */ } }
    try { surf && surf.dispose(); } catch { /* already gone */ }
    try { gpu && gpu.dispose(); } catch { /* already gone */ }
  }

  try {
    gpu = await init();
    if (disposed) return null;
    const high = quality === 'high';
    surf = surface(gpu, canvas, {
      dpr: [0.75, Math.min(window.devicePixelRatio || 1, high ? 1.75 : 1.25)],
      depth: true,
      msaa: high,
      alphaMode: 'premultiplied',
    });

    // A validation error does not throw: draws just stop working while the WebGL bodies stay hidden. Hand the sky back instead.
    gpu.gpu.addEventListener('uncapturederror', (e) => {
      if (disposed) return;
      console.warn('WebGPU error, back to the WebGL scene.', e.error && e.error.message);
      teardown();
    });

    // Nothing is drawn until every layer is built, so a half-ready frame never shows.
    void gpu.lost.then(() => { if (!disposed) { console.warn('WebGPU device lost, back to the WebGL scene'); teardown(); } });

    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), READY_TIMEOUT_MS);
    timers.push(timeout);
    const textures = await loadTextures(gpu, quality, abort.signal);
    clearTimeout(timeout);
    if (disposed) { Object.values(textures).forEach((t) => t.destroy()); return null; }
    layers.push(createEarth(gpu, textures, surf, { quality }), createMoon(gpu, textures, surf, { quality }), createIss(gpu, surf));
    // particles are decoration: if they cannot be built (a missing limit, say), the bodies still run
    try { layers.push(createParticles(gpu, surf, quality)); } catch (err) { console.warn('WebGPU particles unavailable.', err); }
    if (!layers.length) { teardown(); return null; }

    off = scene.onAfterRender(() => {
      if (disposed) return;
      const st = scene.getFrameState();
      const t0 = import.meta.env.DEV ? performance.now() : 0;
      try {
        frame(gpu, (f) => {
          for (const l of layers) if (l.update) l.update(f, st);
          f.pass({ target: surf, clear: [0, 0, 0, 0] }, (pass) => {
            for (const l of layers) l.draw(pass, st);
          });
        });
      } catch (err) {
        // a frame that throws would freeze the last image over a hidden WebGL scene: hand the sky back instead
        console.warn('WebGPU frame failed, back to the WebGL scene.', err);
        teardown();
        return;
      }
      if (import.meta.env.DEV) { // dev only: submit-to-done time per frame, for budget checks (window.__gpuMs)
        void gpu.gpu.queue.onSubmittedWorkDone().then(() => { (window.__gpuMs ||= []).push(performance.now() - t0); });
      }
    });

    // Handover: fade the WebGPU canvas in over the WebGL bodies, then hide the WebGL ones underneath.
    if (import.meta.env.DEV) window.__gpuDev = { gpu, surf, teardown, layers }; // dev only: failure-matrix probes
    canvas.classList.add('is-on');
    timers.push(setTimeout(() => { if (!disposed) scene.setGpuBodies(true); }, FADE_MS + 50));
    active = true;
    return { dispose: teardown, get active() { return active; } };
  } catch (err) {
    console.warn('WebGPU layer unavailable, keeping the WebGL scene.', err);
    teardown();
    return null;
  }
}

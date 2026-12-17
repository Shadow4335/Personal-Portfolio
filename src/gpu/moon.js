// The Moon on the WebGPU canvas: real LRO imagery, position and size taken from the frame state so it always
// agrees with the WebGL scene.
import { draw, geometry, sampler } from 'vgpu';
import { sphere } from 'vgpu/scene';
import moonShader from './moon.wgsl';
import { moonBasis } from './moon-basis.js';

const camSet = (c) => ({ view: c.subarray(0, 16), proj: c.subarray(16, 32), pos: [c[32], c[33], c[34], 0] });
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function createMoon(gpu, textures, surf, { quality }) {
  const high = quality === 'high';
  const mesh = geometry(gpu, sphere({ radius: 1, widthSegments: high ? 128 : 64, heightSegments: high ? 64 : 32 }));
  const samp = sampler(gpu, {
    minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'linear',
    addressModeU: 'repeat', addressModeV: 'clamp-to-edge', maxAnisotropy: high ? 8 : 4,
  });
  const moon = draw(gpu, {
    shader: moonShader, geometry: mesh, cull: 'back',
    set: { colorTex: textures.moonColor, heightTex: textures.moonHeight, samp },
  });
  return {
    draw(pass, st) {
      const mp = st.moonPos, r = st.moonRadius, c = st.camera;
      const dMoon = Math.hypot(c[32] - mp[0], c[33] - mp[1], c[34] - mp[2]);
      if (dMoon >= 600) return; // as in the WebGL scene
      const b = moonBasis(mp);
      const earth = norm([-mp[0], -mp[1], -mp[2]]);
      moon.set({
        camera: camSet(c),
        m: {
          center: [mp[0], mp[1], mp[2], r],
          ax: [...b.x, 0], ay: [...b.y, 0], az: [...b.z, 0],
          sun: [st.sun[0], st.sun[1], st.sun[2], 0],
          earth: [...earth, 0.14],
          params: [st.exposure, 1 - smooth(0.2, 3.0, dMoon - r), 3.2, high ? 24 : 12],
        },
      });
      pass.draw(moon);
    },
    dispose() {},
  };
}

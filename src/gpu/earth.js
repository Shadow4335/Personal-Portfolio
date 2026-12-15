// Earth and its atmosphere on the WebGPU canvas. Drawn from the shared frame state; owns its GPU objects.
import { draw, geometry, sampler } from 'vgpu';
import { sphere } from 'vgpu/scene';
import earthShader from './earth.wgsl';
import atmoShader from './atmosphere.wgsl';

const ATMO_R = 1.035;                 // analytic top of atmosphere, as in the WebGL scene
const ATMO_GEO_R = ATMO_R * 1.012;    // mesh radius, slightly larger so facets never clip the glow
const FAR_HIDE = 3000;                // beyond this the WebGL scene shows the Pale Blue Dot instead

const camSet = (c) => ({ view: c.subarray(0, 16), proj: c.subarray(16, 32), pos: [c[32], c[33], c[34], 0] });

export function createEarth(gpu, textures, surf, { quality }) {
  const high = quality === 'high';
  const seg = high ? [256, 128] : [96, 48];
  const planet = geometry(gpu, sphere({ radius: 1, widthSegments: seg[0], heightSegments: seg[1] }));
  const shell = geometry(gpu, sphere({ radius: ATMO_GEO_R, widthSegments: 160, heightSegments: 80 }));
  const samp = sampler(gpu, {
    minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'linear',
    addressModeU: 'repeat', addressModeV: 'clamp-to-edge', maxAnisotropy: high ? 8 : 4,
  });

  const earth = draw(gpu, {
    shader: earthShader, geometry: planet, cull: 'back',
    set: { colorTex: textures.earthColor, lightsTex: textures.earthLights, specTex: textures.earthSpec, normalTex: textures.earthNormal, samp },
  });
  // outside the atmosphere: front faces, tested against the planet and Moon. Inside: back faces, no depth test.
  const atmoOptions = { shader: atmoShader, geometry: shell, blend: 'premultiplied' };
  const atmoOut = draw(gpu, { ...atmoOptions, cull: 'back', depth: { write: false } });
  const atmoIn = draw(gpu, { ...atmoOptions, cull: 'front', depth: false });

  const atmoStatic = {
    betaR: [5.8 * 1.9, 13.5 * 1.9, 33.1 * 1.9, 0],
    ozone: [2.4, 6.8, 0.3, 0],
  };
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const steps = high ? 16 : 8;
  const octaves = high ? 6 : 4;

  return {
    draw(pass, st) {
      const c = st.camera;
      const dE = Math.hypot(c[32], c[33], c[34]);
      if (dE >= FAR_HIDE) return;
      const cam = camSet(c);
      const sun = [st.sun[0], st.sun[1], st.sun[2], 0];
      earth.set({
        camera: cam,
        u: {
          sun,
          spin: [Math.cos(st.earthRotY), Math.sin(st.earthRotY), st.time * 0.0004 * Math.PI * 2, st.time],
          params: [st.exposure, 1.3, 1 - smooth(0.12, 0.5, dE - 1), octaves],
        },
      });
      pass.draw(earth);
      const inside = dE < 1.2;
      const atmo = inside ? atmoIn : atmoOut;
      atmo.set({
        camera: cam,
        a: {
          sun, betaR: atmoStatic.betaR, ozone: atmoStatic.ozone,
          coef: [8.0, 0.0055, 0.002, 5.0],
          misc: [1 - smooth(0.004, 0.035, dE - 1), st.exposure, steps, ATMO_R],
        },
      });
      pass.draw(atmo);
    },
    dispose() {},
  };
}

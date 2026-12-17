// What the WebGPU layer loads. Pure data, no vgpu or three: tests and the build script read it too.
// `high` and `low` are the pixel sizes the textures are uploaded at for each quality tier; the files
// themselves are written once by scripts/make-textures.mjs at the `high` size.

export const TEX_BASE = '/tex/';
export const TOTAL_BUDGET_BYTES = 8 * 1024 * 1024;

export const TEXTURES = {
  earthColor: { file: 'earth-color.webp', high: [8192, 4096], low: [4096, 2048], srgb: true },
  earthLights: { file: 'earth-lights.webp', high: [2048, 1024], low: [1024, 512], srgb: true },
  earthSpec: { file: 'earth-spec.webp', high: [2048, 1024], low: [1024, 512], srgb: false },
  earthNormal: { file: 'earth-normal.webp', high: [2048, 1024], low: [1024, 512], srgb: false },
  earthClouds: { file: 'earth-clouds.webp', high: [4096, 2048], low: [2048, 1024], srgb: false },
  moonColor: { file: 'moon-color.webp', high: [4096, 2048], low: [2048, 1024], srgb: true },
  moonHeight: { file: 'moon-height.webp', high: [2048, 1024], low: [1024, 512], srgb: false },
};

export function texturePlan(quality) {
  const tier = quality === 'low' ? 'low' : 'high';
  return Object.entries(TEXTURES).map(([key, t]) => ({ key, url: TEX_BASE + t.file, size: t[tier], srgb: t.srgb }));
}

// Level sizes of a full mip chain, base first, down to 1x1.
export function mipSizes(w, h) {
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1) throw new RangeError(`bad texture size ${w}x${h}`);
  const out = [[w, h]];
  while (w > 1 || h > 1) {
    w = Math.max(1, w >> 1);
    h = Math.max(1, h >> 1);
    out.push([w, h]);
  }
  return out;
}

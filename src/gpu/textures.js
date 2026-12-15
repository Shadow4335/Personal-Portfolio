// Fetches the manifest textures and uploads each with a full mip chain.
// Decoding uses colorSpaceConversion 'none' so the bytes reach the GPU untouched; colour maps go into an
// *-srgb format (the hardware decodes on sampling), data maps into plain rgba8unorm.
import { texture } from 'vgpu';
import { texturePlan, mipSizes } from './manifest.js';

const USAGE = ['texture_binding', 'copy_dst', 'render_attachment'];

async function fetchBitmap(url, signal) {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
}

async function upload(gpu, entry, signal) {
  const [w, h] = entry.size;
  const levels = mipSizes(w, h);
  const tex = texture(gpu, {
    kind: '2d',
    size: [w, h],
    format: entry.srgb ? 'rgba8unorm-srgb' : 'rgba8unorm',
    usage: USAGE,
    mipLevelCount: levels.length,
    label: entry.key,
  });
  try {
    // decode straight to the tier's size (the file holds the high-quality size), then halve level by level
    let src = await fetchBitmap(entry.url, signal);
    if (src.width !== w || src.height !== h) {
      const scaled = await createImageBitmap(src, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high', colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
      src.close();
      src = scaled;
    }
    const queue = gpu.gpu.queue;
    for (let level = 0; level < levels.length; level++) {
      const [lw, lh] = levels[level];
      if (level > 0) {
        const next = await createImageBitmap(src, { resizeWidth: lw, resizeHeight: lh, resizeQuality: 'high', colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
        src.close();
        src = next;
      }
      queue.copyExternalImageToTexture({ source: src }, { texture: tex.gpu, mipLevel: level, premultipliedAlpha: false }, [lw, lh]);
    }
    src.close();
    return tex;
  } catch (err) {
    tex.destroy();
    throw err;
  }
}

// Resolves with { key: Texture } for every manifest entry, or rejects (and frees what it made) on the first failure.
export async function loadTextures(gpu, quality, signal) {
  const made = [];
  try {
    const entries = texturePlan(quality);
    const out = {};
    await Promise.all(entries.map(async (e) => { const t = await upload(gpu, e, signal); made.push(t); out[e.key] = t; }));
    return out;
  } catch (err) {
    made.forEach((t) => { try { t.destroy(); } catch { /* gone */ } });
    throw err;
  }
}

// Rebuilds public/tex/*.webp for the WebGPU layer. Only needed when the textures change; the output is committed.
//   node scripts/make-textures.mjs
// Needs macOS `sips` (resize), `magick` (channel and level work, brew install imagemagick) and `cwebp` (brew install webp). Sources are cached in the OS temp dir.
//
// Sources (NASA imagery is public domain; the Earth lights, specular and normal maps come from the three.js
// examples, themselves derived from NASA data):
//   Earth colour   NASA Blue Marble Next Generation with topography and bathymetry, April 2004, 21600x10800
//                  https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography-bathymetry/april/world.topo.bathy.200404.3x21600x10800.jpg
//   Moon colour    NASA SVS / LRO LROC colour mosaic, 4096x2048
//                  https://assets.science.nasa.gov/content/dam/science/cds/svs/a000000/a004700/a004720/lroc_color_poles_4k.tif
//   Moon height    NASA SVS / LRO LOLA elevation, 16-bit, 5760x2880 (levels fitted to the 8-bit ldem_3 scale)
//                  https://assets.science.nasa.gov/content/dam/science/cds/svs/a000000/a004700/a004720/ldem_16_uint.tif
//   Earth clouds   blue channel of three.js earth_bump_roughness_clouds_4096.jpg, from Solar System Scope textures
//                  (https://www.solarsystemscope.com/textures/, CC BY 4.0: credit them wherever the site credits imagery)
//   Earth lights, specular, normal   mrdoob/three.js examples/textures/planets (2048x1024)
//                  https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/textures/planets/

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEXTURES, TOTAL_BUDGET_BYTES } from '../src/gpu/manifest.js';

const THREE = 'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/textures/planets/';
// the content/dam path serves originals; svs.gsfc.nasa.gov now redirects to a CDN that downscales to 1280 wide
const SVS = 'https://assets.science.nasa.gov/content/dam/science/cds/svs/a000000/a004700/a004720/';
const BMNG = 'https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography-bathymetry/april/';
// key -> [source url, cwebp args, optional magick ops applied to the source before resizing]
const JOBS = {
  earthColor: [BMNG + 'world.topo.bathy.200404.3x21600x10800.jpg', ['-q', '80', '-m', '6']],
  earthLights: [THREE + 'earth_lights_2048.png', ['-q', '86', '-m', '6']],
  earthSpec: [THREE + 'earth_specular_2048.jpg', ['-q', '86', '-m', '6']],
  earthNormal: [THREE + 'earth_normal_2048.jpg', ['-near_lossless', '70', '-m', '6']],
  earthClouds: [THREE + 'earth_bump_roughness_clouds_4096.jpg', ['-q', '84', '-m', '6'], ['-channel', 'B', '-separate']],
  moonColor: [SVS + 'lroc_color_poles_4k.tif', ['-q', '82', '-m', '6']],
  moonHeight: [SVS + 'ldem_16_uint.tif', ['-lossless', '-m', '6'], ['-level', '2.78%,63.17%']],
};

for (const tool of ['sips', 'magick', 'cwebp']) {
  try { execFileSync('which', [tool], { stdio: 'ignore' }); } catch { console.error(`missing tool: ${tool}`); process.exit(1); }
}

const cache = join(tmpdir(), 'av-tex-src');
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'tex');
mkdirSync(cache, { recursive: true });
mkdirSync(out, { recursive: true });

let total = 0;
for (const [key, [url, args, ops]] of Object.entries(JOBS)) {
  const t = TEXTURES[key];
  const src = join(cache, url.split('/').pop());
  if (!existsSync(src)) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    writeFileSync(src, Buffer.from(await res.arrayBuffer()));
  }
  const png = join(cache, `${key}.png`);
  if (ops) execFileSync('magick', [src, ...ops, '-resize', `${t.high[0]}x${t.high[1]}!`, '-depth', '8', png], { stdio: 'ignore' });
  else execFileSync('sips', ['-z', String(t.high[1]), String(t.high[0]), '-s', 'format', 'png', src, '--out', png], { stdio: 'ignore' });
  const dest = join(out, t.file);
  execFileSync('cwebp', [...args, '-quiet', png, '-o', dest]);
  const size = statSync(dest).size;
  total += size;
  console.log(`${t.file}  ${t.high[0]}x${t.high[1]}  ${(size / 1048576).toFixed(2)} MB`);
}
console.log(`total ${(total / 1048576).toFixed(2)} MB of ${(TOTAL_BUDGET_BYTES / 1048576).toFixed(0)} MB`);
if (total > TOTAL_BUDGET_BYTES) { console.error('over budget: lower the quality settings'); process.exit(1); }

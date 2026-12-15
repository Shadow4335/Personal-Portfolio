# VGPU Flight Layer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On WebGPU browsers, render photo-real Earth and Moon, a modelled ISS and GPU particles with VGPU above the existing WebGL scene, and give the camera a spring-based, ISS-aware movement on every browser.

**Architecture:** The three.js scene stays the owner of time, scroll and camera. It exposes a per-frame state (matrices, sun, ISS) and a hook that runs after `renderer.render`. A new lazy chunk `src/gpu/` creates a VGPU `surface` on a second transparent canvas stacked above the WebGL canvas, draws Earth, atmosphere, Moon, ISS and particles into one depth-tested pass, and, once ready, hides the WebGL scene's own Earth/Moon/atmosphere/ISS dot. Any failure removes the layer and the WebGL bodies reappear.

**Tech Stack:** vgpu (WebGPU, WGSL), `@vgpu/wgsl` Vite loader, three.js 0.187 (unchanged renderer), `node --test`, ImageMagick + `cwebp` for texture prep.

**Spec:** `docs/superpowers/specs/2026-12-15-vgpu-flight-layer-design.md`

## Global Constraints

- WebGPU layer only; no change of three.js to `WebGPURenderer`; GLSL sky, stars, sun, beam and rings are untouched.
- Versions: `npm install vgpu@latest` and `npm install -D @vgpu/wgsl` (0.6.0 at design time); the lockfile pins them. Read APIs from `npx vgpu docs cat ...` of the installed version, not from memory.
- CSP in `vercel.json` stays `script-src 'self'; connect-src 'self'; img-src 'self' data: blob:`. Any CSP edit is called out in the final report.
- The layer is a separate lazy chunk, initialised only after the intro has launched; nothing from `src/gpu/` is imported eagerly by `src/main.js` or `scene.js`.
- Pure modules (`src/spring.js`, `src/iss-bias.js`, `src/gpu/orbit.js`, `src/gpu/camera-state.js`, `src/gpu/stage.js`, `src/gpu/iss-scale.js`, `src/gpu/iss-model.js`, `src/gpu/manifest.js`) import neither `vgpu`, `three` nor any `.wgsl`, so `node --test` can load them.
- Texture budget: all files under `public/tex/` total at most 8 MB (`8 * 1024 * 1024` bytes), WebP.
- Camera facts to honour: the WebGL camera patches `projectionMatrix.elements[8]` and `[9]` (lens shift) and changes `near` (0.0002 to 20) and `far` every frame; the renderer uses ACES filmic tone mapping at exposure 1.0 with sRGB output.
- Fallbacks: no `navigator.gpu`, `init()` rejecting, texture load failure or timeout (20 s), `prefers-reduced-motion`, and device loss all leave or restore the WebGL bodies; the page must work identically to today.
- Do not commit; the user has not asked for commits. Leave changes in the working tree.

## Review Focus

- ISS exactly behind Earth's limb (and just in front of it): no flicker, no clipping of the exaggerated model into the Earth surface.
- Page loaded mid-scroll at stage 3 to 5 (journey snaps on first `setJourney`): the layer must come up already faded correctly (particles absent) and without a jump.
- Window resize and DPR change while the layer is live: both canvases stay the same size and aligned; no NaN matrices at zero size.
- Tab hidden then shown: both render loops pause and resume together; no huge `dt` jump in the spring or particle step.
- Device loss mid-session: the WebGL Earth, Moon, atmosphere and ISS dot reappear and the page keeps scrolling; no console error loop.
- Tall/narrow viewport (390×844): ISS bias and ISS scale stay sensible (model neither huge nor invisible).
- Spring: a fast fling to the end of the page and back never overshoots past stage bounds `[0, 5]` or oscillates visibly.

---

### Task 1: Texture pipeline and manifest

**Files:**
- Create: `scripts/make-textures.mjs`, `src/gpu/manifest.js`, `public/tex/*.webp` (generated, committed to the working tree)
- Test: `test/textures.test.js`

**Interfaces:**
- Produces from `src/gpu/manifest.js`:
  - `TEX_BASE = '/tex/'`
  - `TEXTURES: Record<'earthColor'|'earthLights'|'earthSpec'|'earthNormal'|'moonColor'|'moonHeight', { file: string, high: [number, number], low: [number, number], srgb: boolean }>` (file name, pixel size for each quality tier, whether the data is colour)
  - `texturePlan(quality: 'high'|'low'): { url: string, key: string, size: [number, number], srgb: boolean }[]`
  - `TOTAL_BUDGET_BYTES = 8 * 1024 * 1024`

- [ ] **Step 1: Write failing tests in `test/textures.test.js`**: `texturePlan('high')` has six entries with urls starting `/tex/` and ending `.webp`; `low` sizes are each ≤ the matching `high` sizes; every `file` exists under `public/tex/`; the sum of file sizes of the files `texturePlan('high')` names is `<= TOTAL_BUDGET_BYTES`; `earthColor` and `moonColor` are `srgb: true`, `earthSpec`, `earthNormal`, `moonHeight` are `srgb: false`.
- [ ] **Step 2: Run `node --test test/textures.test.js`.** Expected: FAIL (module missing).
- [ ] **Step 3: Implement `src/gpu/manifest.js`** with the exports above. High sizes: earth colour 8192×4096, lights 4096×2048, spec 4096×2048, normal 4096×2048, moon colour 4096×2048, moon height 2048×1024; low halves each. Pick quality (WebP q) values in the script so the totals fit the budget.
- [ ] **Step 4: Implement `scripts/make-textures.mjs`** (`node scripts/make-textures.mjs`): downloads sources to a temp dir, resizes with `magick`, encodes with `cwebp`, writes `public/tex/<file>`; fails loudly if `magick` or `cwebp` is missing; writes a header comment listing each source URL and licence (NASA public domain). Sources (verified at design time): Blue Marble `https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography-bathymetry/april/world.topo.bathy.200404.3x21600x10800.jpg`; Moon colour `https://svs.gsfc.nasa.gov/vis/a000000/a004700/a004720/lroc_color_poles_2k.tif` and elevation `.../ldem_3_8bit.jpg`; lights/spec/normal from `https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/textures/planets/` (`earth_lights_2048.png`, `earth_specular_2048.jpg`, `earth_normal_2048.jpg`). Where a source is lower resolution than the target, upscale only to its native size and record the real size in the manifest. Look for a NASA-hosted night-lights map (Black Marble) and a higher-resolution Moon map first; use them if reachable and record what was used.
- [ ] **Step 5: Run the script, then `node --test test/`.** Expected: all pass, `du -ch public/tex/*.webp | tail -1` at most 8 MB.
- [ ] **Step 6: Add credits** to `README.md` (Credits section) and the page's existing credits area in `index.html`: NASA Visible Earth (Blue Marble), NASA SVS / LRO (Moon), and the three.js texture origin you confirmed.

---

### Task 2: Pure helpers (spring, ISS orbit, camera pack, framing, scale, stage weights)

**Files:**
- Create: `src/spring.js`, `src/iss-bias.js`, `src/gpu/orbit.js`, `src/gpu/camera-state.js`, `src/gpu/iss-scale.js`, `src/gpu/stage.js`
- Test: `test/spring.test.js`, `test/iss-bias.test.js`, `test/gpu-helpers.test.js`

**Interfaces (all produced here, consumed by Tasks 3 to 8):**
- `springStep(s: {x:number, v:number}, target: number, dt: number, omega: number): void` mutates `s` with the exact critically damped solution; `dt <= 0` or non-finite leaves `s` unchanged; `dt` is clamped to 0.1.
- `issBias(opts: { camPos:[n,n,n], camForward:[n,n,n], camUp:[n,n,n], issPos:[n,n,n], fovDeg:number, aspect:number, weight:number, maxDeg:number }): { yaw:number, pitch:number }` (radians): the small rotation toward the ISS, scaled by `weight` and clamped to `maxDeg`; `{yaw:0, pitch:0}` when `weight` is 0, when the ISS is hidden behind Earth (unit sphere at origin) from `camPos`, or any input is non-finite.
- `extrapolateIss(p0:[n,n,n], normal:[n,n,n], dtSeconds:number): [n,n,n]` rotates unit vector `p0` about unit `normal` by `ISS_RATE * dtSeconds`; `ISS_RATE = (2 * Math.PI) / 5561` rad/s; `dtSeconds` clamped to `[0, 120]`.
- `packCamera(view: ArrayLike<number>, proj: ArrayLike<number>, camPos: ArrayLike<number>, out?: Float32Array): Float32Array` returns 36 floats: view (16), projection (16), camera position (3) and one pad float; column-major, as three's `Matrix4.elements`; also provide `viewProjection(view, proj, out?: Float32Array): Float32Array` (16 floats).
- `issLengthWorld(opts: { dist:number, fovDeg:number, viewportPx:number, targetPx:number, minLen:number, maxLen:number }): number` world length for the model to appear `targetPx` long, clamped to `[minLen, maxLen]`; `ISS_TRUE_LEN = 109 / 6371000` (Earth radii).
- `stageWeights(t: number): { dust:number, sparkle:number, trail:number, iss:number }` each in `[0,1]`: `dust` is 1 for `t <= 1`, falls smoothly to 0 by `t = 3`, 0 beyond; `sparkle` is 1 for `t <= 2`, 0 by `t = 3.5`; `trail` and `iss` are 1 for `t <= 1.3`, 0 by `t = 2.2`.

- [ ] **Step 1: Write failing tests.** Spring: converges to the target within 1e-3 after 2 s at `omega = 6` from a unit step; never overshoots a step input (max `x <= target`); same result for one step of `dt=0.1` and ten of `dt=0.01` within 1e-6; `dt = NaN` and `dt = -1` are no-ops. ISS orbit: `dt = 0` returns `p0`; unit length preserved at several `dt`; quarter period (`5561/4` s) for `p0=[1,0,0]`, `normal=[0,1,0]` gives `[0,0,-1]` within 1e-6 (right-handed rotation about +Y); `dt` beyond 120 behaves as 120. `issBias`: weight 0 gives zeros; magnitude never exceeds `maxDeg`; ISS straight ahead gives zeros; ISS 20° to the right (camera forward `[0,0,-1]`, up `[0,1,0]`) with `maxDeg = 12`, `weight = 1` gives `yaw` of the right sign and magnitude `12°`; ISS behind the unit sphere from the camera gives zeros. `packCamera`: identity view and projection give an identity block; camera position lands at floats 32 to 34; a projection with `elements[8] = 0.3` keeps it at float index 24. `issLengthWorld`: at `fovDeg = 50`, `viewportPx = 800`, `targetPx = 48`, `dist = 1` returns `2 * 1 * Math.tan(25° in rad) * 48 / 800` within 1e-9 when inside the clamps; monotonic in `dist`; clamps hold. `stageWeights`: values at `t = 0, 1, 2, 3, 4, 5` match the definitions above; all outputs in `[0,1]`.
- [ ] **Step 2: Run `node --test test/`.** Expected: FAIL for the new files.
- [ ] **Step 3: Implement the six modules** to the signatures above (smoothstep falloffs for the weights; clamp `acos` inputs; guard every non-finite input).
- [ ] **Step 4: Run `node --test test/`.** Expected: all tests PASS.

---

### Task 3: Scene movement, ISS framing and the layer hooks in `scene.js`

**Files:**
- Modify: `src/scene/scene.js`
- Test: reuses Task 2 tests; visual verification with the WebGL path

**Interfaces:**
- Consumes: `springStep`, `issBias`, `extrapolateIss`, `packCamera` from Task 2 (imported statically; they are tiny).
- Produces on the object returned by `createScene`:
  - `getFrameState(): { camera: Float32Array /* packCamera layout, reused buffer */, near:number, far:number, fovDeg:number, aspect:number, sun:[n,n,n], issPos:[n,n,n] /* extrapolated, world units, includes ISS_R */, issNormal:[n,n,n], moonPos:[n,n,n], moonRadius:number, t:number /* tCur */, time:number /* seconds */, velocity:number, exposure:number, width:number, height:number /* CSS px */ }`
  - `onAfterRender(cb: () => void): () => void` registers a callback run after `renderer.render` in the frame loop; returns an unsubscribe function; exceptions in `cb` are caught, logged once, and unsubscribe `cb`.
  - `setGpuBodies(active: boolean): void` sets `visible = !active` on the Earth, Earth atmosphere (both shells), Moon, ISS dot marker and ISS-adjacent dot objects, so the VGPU layer owns them; `false` restores them.

- [ ] **Step 1: Replace the journey easing** (`tCur += (tTarget - tCur) * (1 - Math.exp(-dt * 5.0))`, `scene.js:1231`) with `springStep` on a `{x: tCur, v}` state, `omega = 5.5`; keep the first-call snap and the `|tTarget - tCur| < 1e-4` settle; clamp `tCur` into `[0, 5]` after each step.
- [ ] **Step 2: Add camera feel terms** beside the existing drift/shake code (`scene.js:1250`): roll `= -clamp(velS / 60, 0, 1) * 1.2 * DEG` added to `roll`, and an extra FOV term `+ 2 * clamp(velS / 45, 0, 1)` on top of the existing `kick`; both are 0 when `reducedMotion`. Keep the existing kick and star stretch.
- [ ] **Step 3: ISS position state:** keep the live sample from `setIss` plus its orbit normal (`N`) and the sample's timestamp; each frame compute `issPos = extrapolateIss(P0, N, now - sampleTime) * ISS_R` and use it to place the existing ISS marker (so the dot moves smoothly on the WebGL path too).
- [ ] **Step 4: ISS framing bias:** after `journeyPose` and before the drift code, add the `issBias` yaw/pitch (as an extra small rotation quaternion multiplied into `camera.quaternion`) with `weight = 1 - smooth(0, 1.4, tCur)` (strongest at the hero, fading out by the About stage), `maxDeg = 10`; at stage 1 (About, camera at GEO) also bias the camera azimuth around Earth toward the ISS by up to 15° with the same weight shape applied to `pose.pos` (rotate `pose.pos` about world Y and keep the existing look target). Zero when the intro is running (`intro < 1`) so the opening framing is untouched.
- [ ] **Step 5: Implement `getFrameState`, `onAfterRender`, `setGpuBodies`** as above; `packCamera` is called on `camera.matrixWorldInverse` and `camera.projectionMatrix` after the lens-shift patch (`scene.js:1277`).
- [ ] **Step 6: Verify (WebGL path).** `node --test test/` passes; `npx vite build` is clean; run `npm run dev`, open the page in Chrome, scroll through all six stages, and confirm: no jumps at stage handovers, fast flings settle without overshoot, the ISS dot moves continuously between polls, hero framing leans toward the live ISS when it is on the daylit side. Capture hero and About frames.

---

### Task 4: VGPU layer shell: install, loader, canvas, lifecycle, fallback

**Files:**
- Modify: `package.json`, `vite.config.js`, `index.html`, `src/styles.css`, `src/main.js`
- Create: `src/gpu/index.js`, `src/gpu/wgsl-env.d.ts` (only if the repo uses TS types; otherwise skip), `src/gpu/common.wgsl`

**Interfaces:**
- Consumes: `scene.getFrameState`, `scene.onAfterRender`, `scene.setGpuBodies` (Task 3), `texturePlan` (Task 1).
- Produces: `createGpuLayer({ canvas: HTMLCanvasElement, scene, quality: 'high'|'low', reducedMotion: boolean }): Promise<{ dispose(): void } | null>` resolving `null` (never rejecting) when the layer cannot run; and `common.wgsl` exporting `aces(c: vec3f) -> vec3f`, `to_srgb(c: vec3f) -> vec3f`, and the shared `Camera` and `Sun` struct layouts used by Tasks 5 to 8.

- [ ] **Step 1: Install and wire the loader.** `npm install vgpu@latest`, `npm install -D @vgpu/wgsl`; add `wgslVitePlugin()` to `vite.config.js` (docs: `vgpu docs cat nextjs.md`, Vite section). Run `npx vgpu doctor`; record the verdict. Note any CSP or worker needs.
- [ ] **Step 2: Add the second canvas** `<canvas class="space-gpu" aria-hidden="true"></canvas>` right after the existing `.space` canvas in `index.html`; CSS: same fixed full-viewport box as `.space`, `pointer-events: none`, `opacity: 0`, `transition: opacity 0.7s`, `z-index` directly above `.space` and below the grain/main layers; `.space-gpu.is-on { opacity: 1 }`.
- [ ] **Step 3: Implement `createGpuLayer`.** Gate: `navigator.gpu` present and not `reducedMotion`; dynamic-imported by `main.js` only after launch (find where `launched` is set). `await init()` in try/catch; `surface(gpu, canvas, { dpr: [1, scene's max pixel ratio], depth: true, msaa: quality === 'high', alphaMode: 'premultiplied' })` (check the real option names in the installed docs). One render pass per frame, cleared to transparent, executed from `scene.onAfterRender`. Sync size with the scene's `getFrameState().width/height`. On `gpu.lost`: call `teardown()` which unsubscribes the hook, removes `is-on`, calls `scene.setGpuBodies(false)`, disposes. `dispose()` does the same and is idempotent. Texture loading (Task 5) must finish or time out (20 s) before `is-on` is added and `setGpuBodies(true)` is called, in that order, `setGpuBodies(true)` only after the CSS transition ends.
- [ ] **Step 4: Frame hook skeleton:** this task draws only a debug quad (removed at the end of the task) proving alignment: a small unlit marker drawn at the live ISS position using `packCamera` matrices. Capture a Chrome frame with WebGPU enabled; the marker must sit exactly on the WebGL ISS dot at hero and About.
- [ ] **Step 5: `common.wgsl`** with `aces`, `to_srgb` (the surface format is non-sRGB, so output is encoded manually), a matching exposure uniform; compare a mid-grey pixel against the WebGL canvas to confirm equal tone response.
- [ ] **Step 6: Verify.** `npx vite build` is clean (the layer is a separate chunk: confirm in the build output); page works with the `navigator.gpu` check forced false (devtools override or `--disable-features=WebGPU`): no layer, no console errors, WebGL bodies visible.

---

### Task 5: Real Earth and atmosphere

**Files:**
- Create: `src/gpu/textures.js`, `src/gpu/earth.js`, `src/gpu/earth.wgsl`, `src/gpu/atmosphere.wgsl`
- Modify: `src/gpu/index.js`

**Interfaces:**
- Consumes: `texturePlan`, `createGpuLayer`'s `gpu`/`surface`, Task 3 frame state, `common.wgsl`.
- Produces: `loadTextures(gpu, quality, signal?: AbortSignal): Promise<Record<string, Texture>>` (fetch each file, `createImageBitmap(blob, { colorSpaceConversion: 'none' })`, upload the base level and a full mip chain built with successive `createImageBitmap(..., { resizeWidth, resizeHeight, resizeQuality: 'high' })` through `gpu.gpu.queue.copyExternalImageToTexture`; textures use `rgba8unorm` or `rgba8unorm-srgb` per `srgb`, usage `['texture_binding','copy_dst','render_attachment']`); `createEarth(gpu, textures, surface): { draw(pass, state): void, dispose(): void }`.

- [ ] **Step 1: Texture loader** with a unit-testable pure helper `mipSizes(w: number, h: number): [number, number][]` exported from `src/gpu/manifest.js` (down to 1×1; test it in `test/textures.test.js` RED first, e.g. `mipSizes(8, 4)` equals `[[8,4],[4,2],[2,1],[1,1]]`).
- [ ] **Step 2: Earth sphere** (a UV sphere from `vgpu/scene`, 256×128 segments on `high`, 96×48 on `low`, radius 1 at the origin, same longitude convention as the WebGL Earth so the continents match: compare the two renderers' output for the Indian subcontinent at the hero). Fragment shader: day colour from Blue Marble; city lights on the night side from the lights map with a soft terminator; ocean sun-glint from the specular map (Blinn-Phong or GGX) using the true sun direction `Sun`; relief from the normal map; procedural animated clouds (two fBM layers at different speeds, using `@vgpu/wgsl-std/noise`) with a cloud-shadow offset on the surface; output through `aces` and `to_srgb`.
- [ ] **Step 2b: Atmosphere pass** (`atmosphere.wgsl`): a slightly larger sphere (radius `1.025`) rendered back-face with additive blend doing single-scattering with Rayleigh and Mie terms and an optical-depth integral of at most 16 steps, tuned to give a blue limb glow and a warm sunset band at the terminator; cheaper step count on `low`.
- [ ] **Step 3: Wire into `createGpuLayer`**: draw Earth, then the atmosphere, in the shared pass with depth test enabled (the Pale Blue Dot stage must still render Earth as a small lit disc; check `t = 5`). Textures load after `init()`; until they resolve, nothing is drawn and `is-on` is not set.
- [ ] **Step 4: Verify with captures** (Chrome with WebGPU) at fixed journey states: hero, About (GEO), cislunar, Pale Blue Dot, desktop 1440×900 and 390×844, each against the WebGL Earth at the same state: continents in the same place, terminator in the same place, no seams at the dateline or poles, no shimmering in a 2-second capture sequence on the ocean glint. Confirm the texture total transfer at the network panel is within budget.

---

### Task 6: Real Moon

**Files:**
- Create: `src/gpu/moon.js`, `src/gpu/moon.wgsl`
- Modify: `src/gpu/index.js`

**Interfaces:**
- Consumes: `textures.moonColor`, `textures.moonHeight`, frame state (`moonPos`, `moonRadius`, `sun`, from Task 3, so `src/gpu/` never imports `scene.js`), `common.wgsl`. The Moon's world position and radius must match the WebGL Moon.
- Produces: `createMoon(gpu, textures, surface): { draw(pass, state): void, dispose(): void }`.

- [ ] **Step 1: Moon sphere and shader:** colour from the LRO map, relief from the height map converted to a normal in-shader (Sobel with a texel-size uniform), Lambert lighting with an opposition-surge brightening near full phase, a soft but accurate terminator, faint earthshine on the dark side using the sun-Earth-Moon geometry; the tidal-locked face orientation matches the WebGL Moon.
- [ ] **Step 2: Verify with captures** at the Moon-flyby stage (`t = 3`) and cislunar (`t = 2`): sun direction agrees with the WebGL sun glare, the limb shows relief, no polar pinching, desktop and narrow.

---

### Task 7: ISS model

**Files:**
- Create: `src/gpu/iss-model.js` (pure), `src/gpu/iss.js`, `src/gpu/iss.wgsl`
- Test: `test/iss-model.test.js`
- Modify: `src/gpu/index.js`

**Interfaces:**
- Consumes: `issLengthWorld`, `stageWeights`, frame state `issPos`, `issNormal`, `sun`.
- Produces: `issParts(): { kind: 'box'|'cylinder', size: [n,n,n], offset: [n,n,n], rotation: [n,n,n] /* euler radians */, material: 'hull'|'panel'|'radiator' }[]` in a unit where the whole station is 1.0 long (pure, no vgpu); `createIss(gpu, surface): { draw(pass, state): void, dispose(): void }`.

- [ ] **Step 1: Write failing tests** for `issParts()`: it returns between 12 and 60 parts; contains exactly 8 `panel` parts (four array pairs); every part's bounding box lies within `[-0.55, 0.55]` along the truss axis (x) and within `[-0.55, 0.55]` on the others; the overall extent along x is between 0.95 and 1.05; every `size` component is positive and finite.
- [ ] **Step 2: Run `node --test test/iss-model.test.js`.** Expected: FAIL.
- [ ] **Step 3: Implement `issParts`:** central truss (long thin box), pressurised modules (cylinders along z), four solar-array pairs at truss ends (large thin panels, gold/blue material), two radiator boxes; the truss axis is x.
- [ ] **Step 4: Implement `createIss`:** build one merged geometry from the parts with `vgpu/scene` primitives, per-part material ids as an attribute; orient the model with the truss along the orbit's normal-perpendicular and the panels tracking the sun (rotate about the truss axis toward `sun`); per-frame length from `issLengthWorld({ dist, fovDeg, viewportPx: height, targetPx: 48, minLen: ISS_TRUE_LEN, maxLen: 0.04 })`; fade by `stageWeights(t).iss`. Shader: Lambert plus a specular on hull, emissive-free panels with a soft blue sheen, shadow from Earth ignored (the depth test against the VGPU Earth hides the model correctly behind the limb).
- [ ] **Step 5: Hide the WebGL ISS dot** when the layer is active (already part of `setGpuBodies`, Task 3); the WebGL orbit ring and trail stay.
- [ ] **Step 6: Verify with captures** at the hero with the ISS in frame (use the scene's `setIss` with a position known to be in view for a fixed frame) at 1440×900 and 390×844: the model is about 48 CSS px long, legible, correctly lit, occluded cleanly at the limb in a frame sequence as it passes behind Earth, with no clipping artefact at the exact limb.

---

### Task 8: GPU particles (wake trail, dust, sparkle)

**Files:**
- Create: `src/gpu/particles.js`, `src/gpu/particles.wgsl`
- Modify: `src/gpu/index.js`

**Interfaces:**
- Consumes: `stageWeights`, frame state (`issPos`, `issNormal`, `velocity`, `time`, camera), `common.wgsl`.
- Produces: `createParticles(gpu, surface, quality): { update(frame, state): void, draw(pass, state): void, dispose(): void }` where `update` encodes a compute dispatch inside the frame.

- [ ] **Step 1: Counts** per quality: trail 2,048 / 512 points, dust 40,000 / 10,000, sparkle 6,000 / 1,500.
- [ ] **Step 2: Trail:** a ring buffer of the last N ISS positions written by a compute kernel each frame (new head at the extrapolated `issPos`, older points fade over about 25 seconds of orbit time); drawn as additive soft points.
- [ ] **Step 3: Dust:** compute kernel advects particles in a camera-centred box with a slow drift; points stretch along screen-space velocity proportional to `velocity`; wrap on exit; fade by `stageWeights(t).dust`.
- [ ] **Step 4: Sparkle:** twinkling points on a sphere around the camera (independent of the WebGL stars), fade by `stageWeights(t).sparkle`; blend additive; depth test against Earth and Moon so nothing sparkles in front of a body.
- [ ] **Step 5: Zero-cost off-stage:** when all weights are 0 the compute dispatch and draws are skipped entirely.
- [ ] **Step 6: Verify with captures** at hero and cislunar, and a frame at `t = 4` (must show no dust or sparkle); a 3-second capture while scrolling fast shows dust streaking; GPU frame cost stays within budget (record `timer(gpu)` average, require under 4 ms on this machine at `high`).

---

### Task 9: Handover, fallbacks, polish and final verification

**Files:**
- Modify: `src/gpu/index.js`, `src/main.js`, `README.md`

- [ ] **Step 1: Handover** exactly as in Task 4 Step 3; verify there is no pop: capture a 2-second burst around the handover at the hero.
- [ ] **Step 2: Failure matrix.** For each of: `navigator.gpu` undefined, `init()` throwing (simulate), a texture 404 (rename a file temporarily), a 20 s stall (simulate with a throttled request), `prefers-reduced-motion`, and `gpu.lost` fired mid-session: confirm the page ends up with WebGL bodies visible, no console error loop, and scrolling still works. Restore any renamed files.
- [ ] **Step 3: Hidden tab / resize / DPR:** hide and show the tab, resize the window, and change zoom: both canvases stay aligned and resume together.
- [ ] **Step 4: Page-load mid-scroll:** reload at stages 3, 4 and 5 (scroll to the section, reload): the layer comes up with particles absent and no jump.
- [ ] **Step 5: Docs:** update the README What's-in-it list (WebGPU layer, textures credits already added) and the Run-it section (`node scripts/make-textures.mjs` is only needed to regenerate textures).
- [ ] **Step 6: Final verification:** `node --test test/` all pass; `npx vite build` clean; list the build output chunk sizes and confirm the initial chunk did not grow by more than the small Task 2 helpers; capture the final six-stage set (desktop and narrow) with and without WebGPU and attach the paths in the report.

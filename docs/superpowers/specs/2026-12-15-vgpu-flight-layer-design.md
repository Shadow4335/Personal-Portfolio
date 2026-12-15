# VGPU flight layer: realistic Earth and Moon, a modelled ISS, GPU particles, better camera movement

## Intent
The 3D scroll journey (`src/scene/scene.js`, three.js `WebGLRenderer`, GLSL) is procedural and sparse: Earth and Moon are generated looks, the ISS is a single point, space between waypoints is empty, and the camera follows scroll with plain smoothing. Use VGPU (WebGPU) to make the scene more realistic and alive for visitors whose browsers support it, while everyone else keeps today's site.

## Goals
- A **VGPU layer** (`src/gpu/`, its own lazy chunk) that renders on a second canvas above the WebGL canvas and shares the WebGL scene's camera so the two line up.
- **Earth** owned by the VGPU layer on WebGPU browsers, with real imagery: NASA Blue Marble colour with topography and bathymetry, Black Marble city lights on the night side, ocean sun-glint from a specular map, relief from a normal/height map, procedural animated cloud layers with shadows, and physically based atmospheric scattering (limb glow, sunset band, rim haze). The Pale Blue Dot stage keeps working (Earth as a near-point at the end of the journey).
- **Moon** owned by the VGPU layer, with real LRO colour and elevation: relief lit by the actual sun direction, a terminator with soft shadowing.
- **ISS model:** a modelled station (central truss, pressurised modules, four large solar-array pairs, radiators) replaces the dot, lit by the scene's sun direction, at the live ISS position, depth-tested against the VGPU Earth in the same pass.
- **Camera framing (decision: option B):** at the low-Earth-orbit and About waypoints the camera is biased toward the live ISS so the model is usually in view. This bias applies to both render paths (on the WebGL path it frames the existing ISS dot).
- **GPU particles (compute):** an ISS wake trail along its orbit; orbital dust that gives parallax and streaks with scroll velocity; a sparkle layer over the starfield. Counts scale with `quality`.
- **Movement:** replace the journey's second smoothing stage with a critically damped spring and add faint idle drift plus velocity-linked roll and a small extra FOV term. This lives in `scene.js` and applies on both render paths.
- **Progressive enhancement:** no `navigator.gpu`, a failed `init()`, textures failing to load in time, `prefers-reduced-motion`, or a lost device means the VGPU layer is never mounted (or is torn down) and the WebGL scene draws its own Earth, Moon and ISS dot exactly as today. While the VGPU layer's textures stream in, the WebGL Earth and Moon stay visible; the handover is a short cross-fade.

## Non-goals
- No move of three.js to `WebGPURenderer` and no change to the GLSL sky, stars, sun, beam, rings or the fallback Earth/Moon code beyond a "hidden when the VGPU layer owns them" switch.
- No GSAP, Lenis, cursor, card, or HTML/CSS motion changes. The opening film is out of scope.
- No Blender step: the ISS is built in code from `vgpu/scene` primitives.

## Anti-goals
- A WebGPU visitor seeing misaligned, flickering or lagging VGPU objects, a visible pop when the VGPU Earth takes over, or Earth and Moon drawn twice.
- Any regression for visitors without WebGPU, including the no-WebGL flat-sky path.
- A larger initial bundle or any extra network request before launch for visitors who never get the VGPU layer, and a download that delays the opening film or the first paint of the hero.
- Unattributed imagery.

## Constraints
- WebGPU only for the layer: `navigator.gpu` plus `await init()` in try/catch.
- Packages: `vgpu` as a dependency, `@vgpu/wgsl` as a devDependency with `wgslVitePlugin()` in `vite.config.js`; shaders are `.wgsl` files. Versions are whatever `npm install` resolves for `latest` (0.6.0 at time of writing), pinned by the lockfile.
- Imagery is NASA public domain, downsampled and compressed into `public/tex/`, loaded only by the VGPU layer after the intro launches. Target total of about 8 MB or less across all maps; a build-time script (`scripts/make-textures.mjs`, ImageMagick `magick` + `cwebp`) reproduces the files from the sources listed in the script header. Attribution lines are added to the README Credits and the page's existing credits area.
- Verified sources at design time: Blue Marble topography and bathymetry (`assets.science.nasa.gov/.../bmng-topography-bathymetry/april/world.topo.bathy.200404.3x21600x10800.jpg`, 28.5 MB, to be downsampled), Moon colour (`svs.gsfc.nasa.gov/vis/a000000/a004700/a004720/lroc_color_poles_2k.tif`) and elevation (`.../ldem_3_8bit.jpg`). `eoimages.gsfc.nasa.gov` refused connections from the build machine; city lights, a specular map and a normal map are available from the three.js repository's `examples/textures/planets/` (`earth_lights_2048.png`, `earth_specular_2048.jpg`, `earth_normal_2048.jpg`, `moon_1024.jpg`), whose NASA origin the builder confirms before use. The builder finds a NASA-hosted night-lights map if one is reachable and records exactly what was used.
- `vercel.json` CSP is `default-src 'self'; script-src 'self'; img-src 'self' data: blob:; connect-src 'self'`: same-origin texture fetches and `createImageBitmap` of fetched blobs must work without changes (adding `blob:` to `connect-src` is acceptable only if needed, and is called out).
- Performance: the layer pauses with the scene when the tab is hidden, caps device-pixel ratio like the scene, and stays within the scene's existing adaptive pixel-ratio budget; quality `low` uses smaller textures and fewer particles.
- Tests: pure CPU logic (orbit path sampling and extrapolation, spring, camera-state packing, ISS framing bias, particle seeding, texture manifest) is unit-tested with `node --test`; shaders are checked with `vgpu/node` static renders where a headless adapter exists, otherwise by browser frame captures at fixed `t` and scroll positions.

## Approaches
1. **VGPU layer owns Earth, Moon, atmosphere, ISS, particles; WebGL keeps sky, stars, sun and the fallback bodies (chosen).** The WebGL scene remains the owner of time, scroll and camera and exposes read-only camera, sun and ISS state each frame; the VGPU layer draws its opaque bodies and atmosphere above the WebGL frame with its own depth buffer, and the WebGL scene hides its Earth, Moon and atmosphere while the layer is active. Depth between Earth and ISS is exact because both are in one VGPU pass. Cost: two canvases to keep in sync, and the sun glare/beam (drawn in WebGL) sits behind the VGPU bodies, which is correct when a body occludes the sun and needs a check when the sun is in front.
2. **Run three on `WebGPURenderer` with VGPU TSL nodes.** One renderer, but it replaces the renderer under 1,450 lines of GLSL and still needs a second path for non-WebGPU browsers. Rejected.
3. **Port the whole scene to VGPU.** Cleanest end state, no fallback, long feature freeze. Rejected.

## Decisions taken with the user
- Keep the existing WebGL scene as the fallback and add a VGPU path (not a replacement).
- Scope: Earth and Moon realism, ISS model, GPU particles, camera movement; GSAP/Lenis/UI motion untouched.
- ISS visibility: option B, bias the camera toward the live ISS at the low-Earth-orbit and About waypoints.
- Realism approach for Earth and Moon: real NASA imagery (option A), not better procedural.

## My calls (not yet agreed with the user)
- ISS is procedural geometry, not a loaded model.
- Clouds stay procedural and animated rather than a static NASA cloud map (they can drift, cast shadows and parallax); a static cloud map is only used if the builder cannot get a good procedural result.
- Spring and drift apply to both render paths; this is a deliberate exception to "unchanged for non-WebGPU visitors": their camera feel improves and the ISS framing bias moves the camera slightly. The spring replaces only the second smoothing stage (`tCur += (tTarget - tCur) * (1 - exp(-5 dt))`); Lenis is not retuned. The existing velocity FOV kick and star stretch stay; roll and a small extra FOV term are additions.
- Between ISS polls (`setIss` arrives every 5 s or 30 s) the layer extrapolates the ISS along its orbit so the model never snaps.
- ISS scale target: about 48 CSS px long at the low-Earth-orbit waypoint, derived from camera distance.
- The VGPU layer draws above the whole WebGL frame, including WebGL's own glows. Dust and sparkles fade by journey stage: present from launch through the geostationary waypoint, faded out by the Moon flyby, absent at Sun-Earth L2 and the Pale Blue Dot. The layer initialises and starts fetching textures only after the intro has launched.
- Sparkles are independent points, not a boost of the existing procedural stars.
- The layer takes the WebGL camera's full view and projection matrices, including the lens shift (`projectionMatrix[8]`, `[9]`) and the per-frame near and far, and uses its own depth range; a small visible error is acceptable if VGPU cannot take an arbitrary projection matrix.
- The layer renders inside the scene's frame callback, right after `renderer.render`.
- Texture format is WebP via `cwebp` (installed on the build machine); the script fails loudly if `magick` or `cwebp` is missing, and the generated files are committed so the Vercel build does not need those tools.

## Left to the builder
Exact particle counts per quality tier, trail length and fade, spring stiffness and damping, ISS part dimensions and materials, atmosphere scattering coefficients, texture resolutions that fit the 8 MB budget, the cross-fade timing, the layer's draw order, and how it is torn down on device loss.

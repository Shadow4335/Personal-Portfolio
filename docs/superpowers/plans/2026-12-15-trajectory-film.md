# Trajectory Film Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the terminal and cockpit beats of the opening film with the poster-style "Trajectory" orbital sequence; keep the name-stars and iris untouched.

**Architecture:** `src/film.js` stays a canvas-2D painter that is a pure function of time `t`. Its exported timeline data (`T`, altitude table, stage marks) is rewritten and unit-tested; the three new beats are new painter functions. `src/intro.js` re-maps chapters, captions and sound cues onto the new timeline; `index.html` gate copy is updated.

**Tech Stack:** Vanilla JS, canvas 2D, GSAP (timeline, already used), `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-15-trajectory-film-design.md`

## Global Constraints

- No VGPU/WebGPU and no new dependencies.
- Film length stays 12 s: `T.end = 12.0`, `T.light = 8.8`, `T.hit = 10.2`, `T.iris = 10.8` (unchanged). `nameStars`, `layoutName`, `aperture` are not modified.
- Palette constants `BONE`, `ICE`, `SIG` only; fonts `MONO`, `DISPLAY` only.
- Esc-skip, reduced motion, same-session skip (`av-launched`), and `lowPower` keep working.
- Do not commit; the user has not asked for commits. Leave changes in the working tree.

## Review Focus

- Narrow portrait viewport (390×844): corner notes and captions must not overlap or clip. Verify by screenshot in Task 2.
- `name` is `null` before the font loads: new beats must not touch `name`. Same for `draw()` being called with `t = T.end` on skip (Task 3 keeps this path).
- Resize mid-film or a zero-size hidden tab: painters must tolerate `w`/`h` of 0 without throwing or producing NaN.
- Reduced motion: no film runs; `intro.js` path unchanged; gate copy must still read correctly.
- Altitude readout never decreases and never shows `NaN` for any `t` in `[0, T.end]` (Task 1 test).

---

### Task 1: Timeline data and readouts

**Files:**
- Modify: `src/film.js` (exports at top only)
- Test: `test/mission.test.js` (rewrite)

**Interfaces:**
- Produces:
  - `T = { poster: 0, burn: 2.8, transfer: 6.2, light: 8.8, hit: 10.2, iris: 10.8, end: 12.0 }`
  - `MARKS: [km:number, label:string, short:string][]` = `[[11,'AIRLINERS','JETS'],[100,'KÁRMÁN LINE','KÁRMÁN'],[408,'ISS ORBIT','ISS'],[384400,'THE MOON','MOON']]`
  - `STAGES: [at:number, label:string][]` = `[[3.4,'MAX-Q'],[4.2,'STAGE SEP'],[5.3,'ORBIT INSERTION'],[6.9,'TRANSLUNAR BURN']]`
  - `altKm(t:number): number`: 0 until `T.burn`, then piecewise-linear through `[3.9,11]`, `[4.7,100]`, `[5.5,408]`, `[T.transfer,408]`, `[T.light,384400]`, flat after.
  - `fmtAlt(km:number): string`: `<1` → `"500 M"`; `<100` → one decimal `"11.0 KM"`; `<10000` → whole km; otherwise whole km with thousands separator `"384,400 KM"`.
- Removes: `PROMPT`, `TYPE_AT`, `BOOT`, `SPOOL`, `CALLOUTS`, `speed`, old `T` keys (`boot`, `roll`, `rotate`, `space`).

- [ ] **Step 1: Rewrite `test/mission.test.js`** with these tests:
  - `altitude only ever goes up`: for `t` 0…`T.end` step 0.05, `altKm(t)` is finite and `>=` the previous value; `altKm(T.burn) === 0`; `altKm(4.7) === 100`; `altKm(T.light) === 384400`.
  - `stages are in order inside the film`: every `STAGES` time is `> T.burn` and `< T.light`, strictly increasing.
  - `marks ascend`: `MARKS` km values strictly increasing.
  - `fmtAlt`: `0 → '0 M'`, `0.5 → '500 M'`, `11 → '11.0 KM'`, `408 → '408 KM'`, `384400 → '384,400 KM'`.
- [ ] **Step 2: Run `node --test test/`**. Expected: FAIL (old exports).
- [ ] **Step 3: Replace the export block at the top of `src/film.js`** (lines 6–32: `T` through `fmtAlt`, including the `table` helper kept) with the interfaces above. Temporarily stub the removed names inside painters so the file still parses; Task 2 deletes those painters.
- [ ] **Step 4: Run `node --test test/`**. Expected: all tests PASS (`iss`, `sky`, `mission`).

---

### Task 2: The three new beats in `film.js`

**Files:**
- Modify: `src/film.js`

**Interfaces:**
- Consumes: Task 1 exports; existing helpers `seg`, `lerp`, `inOut`, `out`, `text`, `stars`, `rng`, `mix`, constants `BONE ICE SIG TAU DEG`.
- Produces: `createFilm(canvas, { lowPower })` still returns `{ drawGate(now), draw(t, irisR), dispose() }`. `draw` now calls, in order: `stars`, `poster`, `burn`, `transfer`, `nameStars`, `aperture`.

- [ ] **Step 1: Delete** `terminal`, `pitch/camH/dist`, `world`, `clouds` (and `puff`), `hud`, `ladder`, `callouts`, `limb`, `banners`, and the `city`/`cloud` arrays and `S` constant. Keep `chart`/`project` (idle gate sky), `stars`, `text`.
- [ ] **Step 2: Implement `poster(t)`** (0–`T.burn`, then fades with the burn): hairline ring centred above `(cx, cy)` with radius `R`; two orbit ellipses (like the reference's `.orbit.high`/`.orbit.low`) stroked with `rgba(BONE,0.32)`, each drawn on with a dash offset over 0–1.6 s; a satellite dot (radius 9 and 5.5) travelling each ellipse; four corner notes in `MONO`: top-left live UTC date and `HH:MM:SS` (from `new Date()` read once at `createFilm`, advanced by `t`), top-right `FLIGHT AV26` / `ARNAV VERMA · ORBIT 01`, bottom-left `28.4°N 77.3°E` / `FARIDABAD`, bottom-right `T+` mission clock (`T+00:00` ticking from `t = T.burn`). Notes fade in staggered 0.3 s apart from 0.4 s. On `narrow`, drop the bottom-right note and use size 9.
- [ ] **Step 3: Implement `burn(t)`** (`T.burn`–`T.transfer`): the ring grows to a limb (arc of radius `Re = max(w,h)*1.4`, same gradient and blue rim glow as the removed `limb`) rising from the bottom; an ember point follows a quadratic Bézier ascent arc from bottom-left `(w*0.12, h*0.92)` to upper right, progress `inOut(seg(t, T.burn, T.transfer - 0.4))`, with a `lineTo` streak of the last 14 sampled points fading out, `shadowBlur` glow in `SIG`, and a thin horizontal lensed flare (a 1 px line, width 20% of `w`, alpha 0.5) through the point. Right-edge tick scale: one tick per `MARKS` entry up to the ISS, labelled with `short`, turning `SIG` once passed; current `fmtAlt(altKm(t))` beside the dot. For each `STAGES` entry, a short cross-tick on the arc and its label for 0.9 s.
- [ ] **Step 4: Implement `transfer(t)`** (`T.transfer`–`T.light`): the two orbit ellipses tilt into perspective by scaling `ry` from full to 0.35 over 1.2 s (`inOut`); a small Moon (radius `R*0.12`, `BONE` fill at 0.9 with a darker crescent shade) fades in at the upper right; the ember dot leaves the ISS orbit along a dashed transfer arc to the Moon; star parallax (`stars` shifted by `-(t - T.transfer) * 12` px, wrapped); the `fmtAlt` readout counts up to `384,400 KM`; everything fades out between `T.light` and `T.light + 0.8` as the name-stars take over.
- [ ] **Step 5: Guard painters** so `w < 1 || h < 1` returns early; no division by `h`/`w` without a guard.
- [ ] **Step 6: Verify visually.** Run `npm run dev`; open the page, enter the film, and capture frames at `t` = 1, 3, 5, 7.5, 9.5 at desktop (1440×900) and narrow (390×844). Expected: no overlap or clipping of notes, readout and ticks; name-stars and iris look unchanged. Fix and re-capture until clean.
- [ ] **Step 7: Run `node --test test/` and `npm run build`**. Expected: PASS and a clean build.

---

### Task 3: Wire `intro.js`, sound cues and gate copy

**Files:**
- Modify: `src/intro.js`, `index.html` (gate card `gate-desc`)

**Interfaces:**
- Consumes: `T`, `STAGES`, `altKm`, `fmtAlt` from `film.js`.

- [ ] **Step 1: Update the import in `src/intro.js`** to `{ createFilm, T, STAGES, altKm, fmtAlt }`; delete usage of `PROMPT`, `TYPE_AT`, `BOOT`, `SPOOL`, `CALLOUTS`.
- [ ] **Step 2: Chapters** become `['01 — Poster', '02 — Burn', '03 — Transfer', '04 — First light']` selected by `t < T.burn ? 0 : t < T.transfer ? 1 : t < T.light ? 2 : 3`.
- [ ] **Step 3: Captions** (`LINES`, typed with the existing `type()` helper): `[0.9, 1.1, 'Faridabad, 28.4°N. A clear night. Flight AV26.']`, `[3.0, 0.9, 'Ignition. Everything below this is air.']`, `[4.8, 0.9, 'Above 100 km the sky stays black, even at noon.']`, `[6.9, 0.9, 'Translunar burn. 384,400 km to the Moon.']`. Radio flag (squelch + quindar) on the first and last.
- [ ] **Step 4: Sound cues:** `sound.music.cue('depart')` at 0; `sound.jet(T.transfer - T.burn)` at `T.burn` (spool, roar, thin-out); `sound.beep(0)` at `T.burn`; `sound.beep(1)` at each `STAGES` time; `sound.whoosh()` at 4.2; `sound.music.cue('climb')` + `setIntensity(0.5, 0.6)` at `T.burn`; `cue('orbit')` + `setIntensity(1, 1.5)` + `sparkle()` at `T.transfer`; clear caption at `T.light`; remainder (`hit`, iris, shutter, scene `setIntro`) unchanged.
- [ ] **Step 5: `frame(t)`** keeps `timeEl.textContent = \`AV26 · ALT ${fmtAlt(altKm(t))}\``.
- [ ] **Step 6: Gate copy** in `index.html`: `gate-desc` becomes "Twelve seconds from a quiet orbit to the stars, then the portfolio. You can skip it any time."
- [ ] **Step 7: Verify.** Run `npm run dev` and play the film through with sound off: chapters tick over at 2.8 s / 6.2 s / 8.8 s; Esc mid-film jumps to the iris; reload in the same session skips the film. Run `node --test test/` and `npm run build`. Expected: all PASS, no console errors.

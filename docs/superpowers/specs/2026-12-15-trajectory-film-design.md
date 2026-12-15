# Opening film redesign: "Trajectory"

## Intent
Replace the terminal and cockpit beats of the opening film with a poster-style orbital sequence inspired by https://stellar-sandbox-eight.vercel.app (hairline rings, orbit ellipses with dots, small corner notes, lensed light streaks, ember/ice palette). It must still say space exploration and aerospace.

## Goals
- New beats from 0 to 8.8s in `src/film.js`; total length stays 12s (`T.end`).
- Keep as they are: the name-stars beat (`nameStars`, `layoutName`, `T.light`/`T.hit`) and the iris (`aperture`, `T.iris`).
- Rework captions, HUD chapters, sound cues (`src/intro.js`) and the gate card copy (`index.html`) to match.

## Non-goals
- No VGPU/WebGPU (flat 2D line work; WebGPU is not universal). No new dependencies.
- No change to the 3D scene, sound engine internals, or the rest of the site.

## Constraints
- Canvas 2D, pure function of time `t`. Skip (Esc), reduced motion, same-session skip and low-power mode keep working.
- Same palette: BONE, ICE, SIG (ember).

## Approaches
1. **Canvas 2D poster film (chosen):** extend `film.js`; reuses the existing clock, name-stars and iris.
2. CSS/SVG poster layer over a small canvas: closer to the reference's markup, but splits timing across CSS and JS.
3. WebGPU via VGPU: rejected, no visible gain.

## Beats
1. **Poster (0–2.8s):** hairline ring, two orbit ellipses with dots and corner notes draw in (live UTC time, FLIGHT AV26, 28.4°N 77.3°E). A satellite dot starts along the orbit.
2. **Burn (2.8–6.2s):** an ember point climbs a curved ascent arc with a lensed streak; the ring swells into Earth's limb with an atmosphere glow; altitude ticks and stage-separation marks; typed caption.
3. **Transfer (6.2–8.8s):** orbits tilt into 3D perspective; the ember dot rides a transfer arc toward a small Moon; star parallax. Then name-stars (existing) and iris (existing).

## Left to the builder
Exact easing, tick spacing, caption wording, and which sound cues map to which beat.

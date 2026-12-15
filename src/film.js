// The opening film, drawn on a 2D canvas as a pure function of time t (seconds).
// intro.js owns the clock, the sound cues and the HTML overlay; this file only paints.
// Three new beats, then the old finish: a poster of orbits and a ring draws in, an ember point
// burns up an ascent arc to orbit, a transfer arc carries it out to the Moon, and the stars pull
// together into my name before the iris opens.

export const T = { poster: 0, burn: 2.8, transfer: 6.2, light: 8.8, hit: 10.2, iris: 10.8, end: 12.0 };

export const MARKS = [[11, 'AIRLINERS', 'JETS'], [100, 'KÁRMÁN LINE', 'KÁRMÁN'], [408, 'ISS ORBIT', 'ISS'], [384400, 'THE MOON', 'MOON']];
export const STAGES = [[3.4, 'MAX-Q'], [4.2, 'STAGE SEP'], [5.3, 'ORBIT INSERTION'], [6.9, 'TRANSLUNAR BURN']];
// altitude (km) through the film: pad, airliners, Kármán line, ISS orbit (held until the translunar burn), then the Moon as the ember arrives
const ALT = [[T.burn, 0], [3.9, 11], [4.7, 100], [5.5, 408], [STAGES[3][0], 408], [T.light - 0.3, 384400]];
function table(rows, x) {
  if (x <= rows[0][0]) return rows[0][1];
  for (let i = 1; i < rows.length; i++) {
    if (x <= rows[i][0]) { const [x0, y0] = rows[i - 1], [x1, y1] = rows[i]; return y0 + (y1 - y0) * ((x - x0) / (x1 - x0)); } // divide first so a knot lands exactly on its value
  }
  return rows[rows.length - 1][1];
}
export const altKm = (t) => table(ALT, t);
export const fmtAlt = (km) => (km < 1 ? `${Math.round(km * 1000)} M` : km < 100 ? `${km.toFixed(1)} KM` : `${Math.round(km).toLocaleString('en-US')} KM`);

// Vertical anchors that keep the altitude scale and the launch point clear of the bottom corner notes on short screens.
export const layoutY = (h, narrow) => {
  const bot = h - (narrow ? 172 : 150); // baseline of the bottom corner notes, above the HUD caption
  return { bot, scaleY0: Math.min(h * 0.8, bot - 36), launchY: Math.min(h * (narrow ? 0.74 : 0.8), bot - 40) };
};

const BONE = '236,230,218';
const ICE = '169,203,236';
const SIG = '255,90,31';
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const seg = (t, a, b) => clamp01((t - a) / (b - a)); // how far t is through [a, b]
const lerp = (a, b, x) => a + (b - a) * x;
const inOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const out = (x) => 1 - Math.pow(1 - x, 3);
const MONO = '"JetBrains Mono Variable", "JetBrains Mono", ui-monospace, monospace';
const DISPLAY = '"Archivo Variable", Archivo, "Helvetica Neue", Arial, sans-serif';

// small seeded RNG so the sky is the same on every visit
function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}


export function createFilm(canvas, { lowPower = false } = {}) {
  const ctx = canvas.getContext('2d');
  const rand = rng(26);
  const sky = Array.from({ length: lowPower ? 320 : 640 }, () => ({ x: rand(), y: rand(), m: rand() ** 3, p: rand() * TAU }));
  const epoch = Date.now(); // the poster's corner clock starts at the real UTC time and ticks with the film
  let w = 0, h = 0, R = 0, cx = 0, cy = 0, narrow = false;
  let g = { P0: [0, 0], C0: [0, 0], C1: [0, 0], M: [0, 0], E: [0, 0], D: [0, 0], arcA: [], arcB: [], low: { x: 0, y: 0, rx: 1, ry: 1, rot: 0 }, high: { x: 0, y: 0, rx: 1, ry: 1, rot: 0 } }; // where the poster's orbits, arcs and Moon sit
  let name = null; // { pts, links, fs, lines, top, lh }

  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, lowPower ? 1.5 : 2);
    w = innerWidth; h = innerHeight; narrow = w < 700;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    R = Math.min(w, h) * (narrow ? 0.36 : 0.29);
    cx = w / 2; cy = h / 2 - (narrow ? h * 0.05 : 0);
    g = {
      P0: [w * (narrow ? 0.55 : 0.2), layoutY(h, narrow).launchY], // the launch point, clear of the corner notes
      C0: narrow ? [w * 0.5, h * 0.3] : [w * 0.17, h * 0.28], // a gravity turn: straight up, then over
      M: narrow ? [w * 0.78, h * 0.2] : [w * 0.84, h * 0.24], // the Moon
      C1: [cx, h * (narrow ? 0.04 : 0.06)],
      high: { x: cx, y: cy - R * 0.15, rx: R * (narrow ? 1.5 : 2.15), ry: R * (narrow ? 0.6 : 0.8), rot: -0.32 },
      low: { x: cx + R * 0.1, y: cy + R * 0.55, rx: R * (narrow ? 1.1 : 1.45), ry: R * (narrow ? 0.4 : 0.5), rot: 0.2 },
    };
    // points that never change with t: where the ascent meets the ISS orbit, where the translunar burn leaves it, and both guide arcs
    g.E = ellPt(g.low, TH_ARR);
    g.D = ellPt({ ...g.low, ry: g.low.ry * tilt(T_DEPART) }, TH_ARR + (T_DEPART - T_COAST) * COAST);
    g.arcA = Array.from({ length: 41 }, (_, i) => bez(g.P0, g.C0, g.E, i / 40));
    g.arcB = Array.from({ length: 41 }, (_, i) => bez(g.D, g.C1, g.M, i / 40));
    name = layoutName();
  }

  // Sample the name into points; each point starts life as a star somewhere in the sky.
  function layoutName() {
    if (w < 1 || h < 1) return null; // hidden tab or zero-size frame: try again on the next resize
    const lines = narrow || w / h < 1.1 ? ['ARNAV', 'VERMA'] : ['ARNAV VERMA'];
    const fs = lines.length === 1 ? Math.min(w * 0.095, h * 0.2) : Math.min(w * 0.19, h * 0.13);
    const off = document.createElement('canvas');
    off.width = Math.ceil(w); off.height = Math.ceil(h);
    const o = off.getContext('2d');
    o.font = `800 ${fs}px ${DISPLAY}`;
    try { o.fontStretch = 'expanded'; } catch { /* older canvas: normal width */ }
    o.textAlign = 'center'; o.textBaseline = 'middle'; o.fillStyle = '#fff';
    const lh = fs * 0.92, top = cy - ((lines.length - 1) * lh) / 2;
    lines.forEach((l, i) => o.fillText(l, cx, top + i * lh));
    const step = Math.max(4, Math.round(fs / (lowPower ? 16 : 22)));
    const data = o.getImageData(0, 0, off.width, off.height).data;
    let pts = [];
    for (let y = 0; y < off.height; y += step) {
      for (let x = 0; x < off.width; x += step) {
        if (data[(y * off.width + x) * 4 + 3] > 140) pts.push({ tx: x, ty: y });
      }
    }
    const r = rng(7);
    for (let i = pts.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [pts[i], pts[j]] = [pts[j], pts[i]]; }
    pts = pts.slice(0, lowPower ? 420 : 900);
    const minX = Math.min(...pts.map((p) => p.tx)), maxX = Math.max(...pts.map((p) => p.tx));
    pts.forEach((p) => { p.sx = r() * w; p.sy = r() * h; p.d = (p.tx - minX) / (maxX - minX || 1); p.m = r(); });
    // constellation-style strokes: each point links to its nearest neighbours
    const links = [], max = step * 1.75;
    for (let i = 0; i < pts.length; i++) {
      const best = [];
      for (let j = i + 1; j < pts.length; j++) {
        const d = Math.hypot(pts[i].tx - pts[j].tx, pts[i].ty - pts[j].ty);
        if (d < max) best.push([d, j]);
      }
      best.sort((a, b) => a[0] - b[0]).slice(0, 2).forEach(([, j]) => links.push([i, j]));
    }
    return { pts, links, fs, lines, top, lh };
  }

  /* ── pieces ───────────────────────────────────────────── */
  function stars(t, alpha, shift = 0) { // shift: sideways drift in px, wrapped, for parallax
    if (alpha <= 0) return;
    for (const s of sky) {
      const a = alpha * (0.2 + 0.8 * s.m) * (0.75 + 0.25 * Math.sin(t * 2.6 + s.p));
      const z = 0.6 + s.m * 1.6;
      ctx.fillStyle = `rgba(${BONE},${a.toFixed(3)})`;
      ctx.fillRect((((s.x * w + shift * (0.4 + s.m)) % w) + w) % w, s.y * h, z, z);
    }
  }

  function text(str, x, y, size, color, align = 'left', weight = 500, font = MONO) {
    ctx.font = `${weight} ${size}px ${font}`;
    ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillStyle = color;
    ctx.fillText(str, x, y);
  }

  /* ── geometry shared by the three beats ───────────────── */
  // point on a tilted ellipse at angle th
  const ellPt = (e, th) => {
    const c = Math.cos(th) * e.rx, s = Math.sin(th) * e.ry, cr = Math.cos(e.rot), sr = Math.sin(e.rot);
    return [e.x + c * cr - s * sr, e.y + c * sr + s * cr];
  };
  const bez = (a, b, c, u) => {
    const v = 1 - u;
    return [v * v * a[0] + 2 * v * u * b[0] + u * u * c[0], v * v * a[1] + 2 * v * u * b[1] + u * u * c[1]];
  };
  const TH_ARR = -1.1, COAST = 1.6, T_COAST = T.transfer - 0.2, T_DEPART = STAGES[3][0]; // coast around the ISS orbit, then the translunar burn
  const tilt = (t) => lerp(1, 0.35, inOut(seg(t, T.transfer, T.transfer + 1.2))); // the orbits lean over as we leave
  const lowAt = (t) => ({ ...g.low, ry: g.low.ry * tilt(t) });
  const highAt = (t) => ({ ...g.high, ry: g.high.ry * tilt(t) });

  // the ember: pad → ascent arc → coast along the ISS orbit → transfer arc to the Moon
  function emberPos(t) {
    if (t <= T.burn) return g.P0;
    if (t <= T_COAST) return bez(g.P0, g.C0, g.E, inOut(seg(t, T.burn, T_COAST)));
    if (t <= T_DEPART) return ellPt(lowAt(t), TH_ARR + (t - T_COAST) * COAST);
    return bez(g.D, g.C1, g.M, inOut(seg(t, T_DEPART, T.light - 0.3)));
  }

  /* ── beat 1: the poster ───────────────────────────────── */
  function note(x, y, align, main, sub, a) {
    if (a <= 0.01) return;
    ctx.letterSpacing = '0.12em';
    text(main, x, y, narrow ? 10 : 12, `rgba(${BONE},${(0.85 * a).toFixed(3)})`, align, 600);
    text(sub, x, y + (narrow ? 15 : 18), narrow ? 8 : 10, `rgba(${ICE},${(0.6 * a).toFixed(3)})`, align, 500);
    ctx.letterSpacing = '0px';
  }

  function poster(t) {
    const a = seg(t, 0, 0.4) * (1 - seg(t, T.light, T.light + 0.8));
    if (a <= 0) return;
    ctx.save();
    ctx.lineWidth = 1;
    // hairline ring: it becomes Earth's limb once the burn starts
    const ringA = a * 0.34 * (1 - seg(t, T.burn + 1, T.burn + 1.6));
    if (ringA > 0) {
      const sw = out(seg(t, T.burn - 0.2, T.burn + 1.6)), Re = limbR(); // radius and centre glide to the limb's circle
      ctx.strokeStyle = `rgba(${BONE},${ringA.toFixed(3)})`;
      ctx.beginPath(); ctx.arc(cx, lerp(cy, limbTop(t) + Re, sw), lerp(R, Re, sw), -Math.PI / 2, -Math.PI / 2 + TAU * out(seg(t, 0.1, 1.5))); ctx.stroke();
    }
    // two orbits that draw themselves on, each with a satellite
    [[highAt(t), 0.3, 9, 0.5, 0.9], [lowAt(t), 0.5, 5.5, -0.7, 1.15]].forEach(([e, delay, dot, ph, sp], i) => {
      const k = out(seg(t, delay, delay + 1.5));
      ctx.strokeStyle = `rgba(${BONE},${(a * 0.3).toFixed(3)})`;
      ctx.beginPath(); ctx.ellipse(e.x, e.y, e.rx, e.ry, e.rot, 0, TAU * k); ctx.stroke();
      const dotA = i === 1 ? 1 - seg(t, T_COAST - 0.6, T_COAST) : 1; // the low orbit's dot gives way to the ember as it arrives
      if (k < 1 || dotA <= 0) return;
      const [x, y] = ellPt(e, ph + t * sp);
      ctx.fillStyle = `rgba(${BONE},${(a * 0.9 * dotA).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(x, y, dot, 0, TAU); ctx.fill();
    });
    ctx.restore();
    // corner notes, staggered in
    const pad = narrow ? 16 : 32, top = narrow ? 76 : 88, bot = layoutY(h, narrow).bot, fade = a * (1 - seg(t, T.light - 0.5, T.light + 0.3));
    const na = (i) => seg(t, 0.4 + i * 0.3, 0.9 + i * 0.3) * fade;
    const now = new Date(epoch + t * 1000);
    const iso = now.toISOString();
    note(pad, top, 'left', iso.slice(0, 10), `${iso.slice(11, 19)} UTC`, na(0));
    note(w - pad, top, 'right', 'FLIGHT AV26', 'ORBIT 01 · ARNAV VERMA', na(1));
    note(pad, bot, 'left', '28.4°N  77.3°E', 'FARIDABAD · LAUNCH SITE', na(2));
    if (!narrow) {
      const m = Math.max(0, t - T.burn);
      note(w - pad, bot, 'right', `T+${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.floor(m % 60)).padStart(2, '0')}`, 'MISSION CLOCK', na(3));
    }
  }

  /* ── beat 2: the burn ─────────────────────────────────── */
  // Earth's curved edge rises from the bottom as the ember climbs; the poster's ring swells into it
  const limbR = () => Math.max(w, h) * 1.4;
  const limbTop = (t) => lerp(h + 30, h * (narrow ? 0.9 : 0.87), out(seg(t, T.burn - 0.2, T.burn + 1.6)));
  function limb(t) {
    const a = seg(t, T.burn - 0.2, T.burn + 1.4) * (1 - seg(t, T.transfer + 0.6, T.light));
    if (a <= 0) return;
    const Re = limbR(), top = limbTop(t);
    ctx.save(); ctx.globalAlpha = a;
    const gr = ctx.createLinearGradient(0, top, 0, h);
    gr.addColorStop(0, '#0d1b30'); gr.addColorStop(1, '#030409');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(cx, top + Re, Re, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(120,175,255,0.8)'; ctx.lineWidth = 3; ctx.shadowColor = 'rgba(90,150,255,0.9)'; ctx.shadowBlur = 24;
    ctx.beginPath(); ctx.arc(cx, top + Re, Re, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
    ctx.restore();
  }

  // altitude scale on the right edge, log, marked with what lives at each height
  function scale(t) {
    const a = seg(t, T.burn, T.burn + 0.5) * (1 - seg(t, T.transfer - 0.4, T.transfer + 0.2));
    if (a <= 0) return;
    const x = w - (narrow ? 16 : 32), y0 = layoutY(h, narrow).scaleY0, y1 = h * 0.3, km = altKm(t);
    const Y = (k) => lerp(y0, y1, Math.log10(1 + k) / Math.log10(1 + 408));
    ctx.save(); ctx.globalAlpha = a; ctx.lineWidth = 1;
    ctx.strokeStyle = `rgba(${BONE},0.3)`;
    ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y1); ctx.stroke();
    ctx.strokeStyle = `rgba(${SIG},0.9)`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, Y(Math.min(km, 408))); ctx.stroke();
    ctx.letterSpacing = '0.1em';
    for (const [mk, label, short] of MARKS.slice(0, 3)) {
      const my = Y(mk), passed = km >= mk;
      ctx.fillStyle = passed ? `rgb(${SIG})` : `rgba(${BONE},0.5)`; ctx.fillRect(x - 8, my - 1, 8, 2);
      text(narrow ? short : label, x - 14, my, narrow ? 8 : 10, `rgba(${BONE},${passed ? 0.9 : 0.45})`, 'right');
    }
    ctx.letterSpacing = '0px';
    ctx.restore();
  }

  function ember(t) {
    const live = seg(t, 0.8, 1.4) * (1 - seg(t, T.light - 0.1, T.light + 0.5));
    if (live <= 0) return;
    const [hx, hy] = emberPos(t), burning = seg(t, T.burn, T.burn + 0.3);
    ctx.save();
    // guide arcs, faint
    ctx.setLineDash([2, 7]); ctx.lineWidth = 1; ctx.strokeStyle = `rgba(${ICE},${(0.22 * live).toFixed(3)})`;
    ctx.beginPath();
    g.arcA.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.stroke();
    if (t > T.transfer) {
      ctx.beginPath();
      g.arcB.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      ctx.globalAlpha = seg(t, T.transfer, T.transfer + 0.6); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.setLineDash([]);
    // stage marks stay behind as small rings, their labels flash
    for (const [at, label] of STAGES) {
      if (t < at) continue;
      const [sx, sy] = emberPos(at), flash = seg(t, at, at + 0.15) * (1 - seg(t, at + 0.75, at + 1.05));
      ctx.strokeStyle = `rgba(${SIG},${(0.5 * live).toFixed(3)})`; ctx.beginPath(); ctx.arc(sx, sy, 5, 0, TAU); ctx.stroke();
      if (flash > 0) { ctx.letterSpacing = '0.14em'; text(label, sx > w * 0.7 ? sx - 14 : sx + 14, sy + 4, narrow ? 9 : 11, `rgba(${BONE},${(flash * live).toFixed(3)})`, sx > w * 0.7 ? 'right' : 'left', 600); ctx.letterSpacing = '0px'; }
    }
    // the streak: recent positions, fading, thinning
    const n = 18, trail = Array.from({ length: n + 1 }, (_, i) => emberPos(Math.max(0, t - i * 0.04))); // trail[i] is i steps back; each point is sampled once
    ctx.lineCap = 'round';
    for (let i = n; i > 0; i--) {
      const p0 = trail[i], p1 = trail[i - 1], k = 1 - i / n;
      ctx.strokeStyle = `rgba(${SIG},${(0.8 * k * live * burning).toFixed(3)})`; ctx.lineWidth = 0.6 + 2.6 * k;
      ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.stroke();
    }
    // lensed flare through the head
    if (burning > 0) {
      const L = w * 0.2, fl = ctx.createLinearGradient(hx - L, 0, hx + L, 0);
      fl.addColorStop(0, `rgba(${ICE},0)`); fl.addColorStop(0.5, `rgba(${ICE},${(0.55 * live * burning).toFixed(3)})`); fl.addColorStop(1, `rgba(${ICE},0)`);
      ctx.fillStyle = fl; ctx.fillRect(hx - L, hy - 0.5, L * 2, 1);
    }
    // the head
    const pulse = 0.75 + 0.25 * Math.sin(t * 6);
    ctx.shadowColor = `rgba(${SIG},0.95)`; ctx.shadowBlur = 18 * pulse;
    ctx.fillStyle = `rgba(${BONE},${live.toFixed(3)})`; ctx.beginPath(); ctx.arc(hx, hy, 3.6, 0, TAU); ctx.fill();
    ctx.restore();
    if (burning > 0 && t < T.light - 0.3) {
      ctx.letterSpacing = '0.1em';
      text(`ALT ${fmtAlt(altKm(t))}`, hx > w * 0.7 ? hx - 14 : hx + 14, hy - 14, narrow ? 9 : 11, `rgba(${ICE},${(0.9 * live).toFixed(3)})`, hx > w * 0.7 ? 'right' : 'left', 600);
      ctx.letterSpacing = '0px';
    }
  }

  /* ── beat 3: the transfer ─────────────────────────────── */
  function moon(t) {
    const a = seg(t, T.transfer, T.transfer + 0.8) * (1 - seg(t, T.light, T.light + 0.8));
    if (a <= 0) return;
    const [mx, my] = g.M, r = R * 0.14;
    ctx.save(); ctx.globalAlpha = a;
    const gr = ctx.createRadialGradient(mx - r * 0.35, my - r * 0.35, r * 0.1, mx, my, r);
    gr.addColorStop(0, '#f3efe6'); gr.addColorStop(0.7, '#b9b3a6'); gr.addColorStop(1, '#4b4a48');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(mx, my, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = `rgba(${BONE},0.35)`; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(mx, my, r + 9, 0, TAU); ctx.stroke();
    ctx.letterSpacing = '0.12em';
    text('THE MOON · 384,400 KM', mx, my + r + 28, narrow ? 8 : 10, `rgba(${BONE},0.8)`, 'center', 600);
    ctx.letterSpacing = '0px';
    ctx.restore();
  }

  // the idle sky behind the sound gate: a slowly turning RA/Dec grid
  function project(raH, dec, ra0, dec0, s) {
    const ra = raH * 15 * DEG, a0 = ra0 * DEG, d = dec * DEG, d0 = dec0 * DEG;
    const cosc = Math.sin(d0) * Math.sin(d) + Math.cos(d0) * Math.cos(d) * Math.cos(ra - a0);
    const x = Math.cos(d) * Math.sin(ra - a0);
    const y = Math.cos(d0) * Math.sin(d) - Math.sin(d0) * Math.cos(d) * Math.cos(ra - a0);
    return [cx - x * s, cy - y * s, cosc > 0]; // east is left on a sky chart
  }
  function chart(t, a) {
    const ra0 = 84 + t * 0.6, dec0 = 4, s = Math.min(w, h) * (narrow ? 1.5 : 1.25);
    ctx.save();
    ctx.globalAlpha = a; ctx.lineWidth = 1; ctx.strokeStyle = `rgba(${ICE},0.13)`;
    for (let dec = -60; dec <= 60; dec += 10) {
      ctx.beginPath();
      for (let ra = ra0 - 90; ra <= ra0 + 90; ra += 3) { const [x, y, v] = project(ra / 15, dec, ra0, dec0, s); if (v) ctx.lineTo(x, y); }
      ctx.stroke();
      const [lx, ly, lv] = project((ra0 + 27) / 15, dec, ra0, dec0, s);
      if (lv && dec) text(`${dec > 0 ? '+' : ''}${dec}°`, lx + 4, ly - 7, 9, `rgba(${ICE},0.4)`);
    }
    for (let ra = Math.floor((ra0 - 90) / 15) * 15; ra <= ra0 + 90; ra += 15) {
      ctx.beginPath();
      for (let dec = -80; dec <= 80; dec += 4) { const [x, y, v] = project(ra / 15, dec, ra0, dec0, s); if (v) ctx.lineTo(x, y); }
      ctx.stroke();
      const [lx, ly, lv] = project(ra / 15, -24, ra0, dec0, s);
      if (lv) text(`${((ra / 15) % 24 + 24) % 24}h`, lx + 4, ly, 9, `rgba(${ICE},0.4)`);
    }
    ctx.restore();
  }

  function nameStars(t) {
    if (!name) return;
    const { pts, links } = name;
    const starA = seg(t, 6.8, 7.8) * (1 - seg(t, T.iris - 0.2, T.iris + 0.4) * 0.6);
    const moving = t > T.light;
    ctx.lineWidth = 1;
    for (const q of pts) {
      const a0 = T.light + 0.1 + q.d * 0.35, a1 = a0 + 1.0; // last letter lands as the name hits
      const k = moving ? inOut(seg(t, a0, a1)) : 0;
      q.x = lerp(q.sx, q.tx, k); q.y = lerp(q.sy, q.ty, k); q.k = k;
      const flying = k > 0 && k < 1;
      const a = starA * (moving ? 0.7 + 0.3 * k : 0.25 + 0.6 * q.m);
      if (flying) {
        // a short streak behind each star while it travels
        const kb = inOut(seg(t - 0.035, a0, a1));
        ctx.strokeStyle = `rgba(${ICE},${(a * 0.35).toFixed(3)})`;
        ctx.beginPath(); ctx.moveTo(lerp(q.sx, q.tx, kb), lerp(q.sy, q.ty, kb)); ctx.lineTo(q.x, q.y); ctx.stroke();
      }
      const z = moving ? (flying ? 2.2 : 1.8) : 0.8 + q.m * 1.2;
      ctx.fillStyle = `rgba(${BONE},${a.toFixed(3)})`;
      ctx.fillRect(q.x - z / 2, q.y - z / 2, z, z);
    }
    const la = seg(t, T.hit - 0.45, T.hit + 0.1) * 0.4 * (1 - seg(t, T.iris - 0.2, T.iris + 0.3) * 0.6);
    if (la > 0) {
      ctx.strokeStyle = `rgba(${ICE},${la.toFixed(3)})`; ctx.lineWidth = 0.7;
      ctx.beginPath();
      for (const [i, j] of links) if (pts[i].k === 1 && pts[j].k === 1) { ctx.moveTo(pts[i].x, pts[i].y); ctx.lineTo(pts[j].x, pts[j].y); } // only once both stars have landed
      ctx.stroke();
    }
    // the solid name lands on top of its own constellation
    const sa = seg(t, T.hit, T.hit + 0.45);
    if (sa > 0) {
      ctx.save();
      ctx.font = `800 ${name.fs}px ${DISPLAY}`;
      try { ctx.fontStretch = 'expanded'; } catch { /* normal width */ }
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.shadowColor = `rgba(${SIG},${0.35 * sa})`; ctx.shadowBlur = 30 * (1 - seg(t, T.hit + 0.3, T.hit + 1.2)) + 6;
      ctx.fillStyle = `rgba(${BONE},${sa})`;
      name.lines.forEach((l, i) => ctx.fillText(l, cx, name.top + i * name.lh));
      ctx.restore();
      const ta = seg(t, T.hit + 0.3, T.hit + 0.8);
      text('B U I L D S   S O F T W A R E  ·  W A T C H E S   T H E   S K Y', cx, name.top + (name.lines.length - 0.35) * name.lh + 18, narrow ? 9 : 12, `rgba(${BONE},${0.7 * ta})`, 'center');
    }
  }

  function aperture(r) {
    if (r <= 0) return;
    // eight blades: chords tangent to the opening, rotating as it widens
    ctx.save();
    ctx.strokeStyle = `rgba(${BONE},0.5)`; ctx.lineWidth = 1;
    const rot = r * 0.0015;
    for (let i = 0; i < 8; i++) {
      const an = rot + (i / 8) * TAU;
      const px = cx + Math.cos(an) * (r + 1), py = h / 2 + Math.sin(an) * (r + 1);
      const dx = -Math.sin(an), dy = Math.cos(an), L = r * 0.9 + 60;
      ctx.beginPath(); ctx.moveTo(px - dx * L * 0.15, py - dy * L * 0.15); ctx.lineTo(px + dx * L, py + dy * L); ctx.stroke();
    }
    ctx.strokeStyle = `rgba(${SIG},0.7)`; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(cx, h / 2, r + 1, 0, TAU); ctx.stroke();
    ctx.restore();
  }

  resize();
  addEventListener('resize', resize);
  // the name needs the real font before it can be sampled
  document.fonts?.load(`800 100px ${DISPLAY}`).then(() => { name = layoutName(); }).catch(() => {});

  return {
    drawGate(now) {
      if (w < 1 || h < 1) return;
      ctx.clearRect(0, 0, w, h);
      stars(now, 0.5);
      chart(now, 0.7);
    },
    draw(t, irisR = 0) {
      if (w < 1 || h < 1) return;
      ctx.clearRect(0, 0, w, h);
      // the sky brightens and drifts as we leave Earth behind; it holds at full as the name gathers
      stars(t, t < T.light ? lerp(0.4, 1, seg(t, T.transfer, T.light)) : 1 - seg(t, T.light, T.light + 1) * 0.5, t > T.transfer ? -(t - T.transfer) * 14 : 0);
      limb(t);
      poster(t);
      scale(t);
      moon(t);
      ember(t);
      nameStars(t);
      aperture(irisR);
    },
    dispose() { removeEventListener('resize', resize); },
  };
}

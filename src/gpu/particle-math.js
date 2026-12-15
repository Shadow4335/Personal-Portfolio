// Pure bookkeeping for the particle layers.
export const PARTICLE_COUNTS = {
  high: { trail: 2048, dust: 40000, sparkle: 6000 },
  low: { trail: 512, dust: 10000, sparkle: 1500 },
};

// How many trail particles to spawn this frame so the ring buffer stays full: count / life per second.
// state = { head, carry } (carry holds the fraction of a particle not yet spawned); returns the slots to refill
// ({ start, count }) and the next state. dt is clamped to 0.1 s; bad input changes nothing.
export function emitPlan(state, dt, count, life) {
  if (!(dt > 0) || !Number.isFinite(dt) || !(life > 0) || !(count > 0)) return { start: state.head, count: 0, next: { ...state } };
  const want = state.carry + (Math.min(dt, 0.1) * count) / life;
  const n = Math.min(count, Math.floor(want));
  return { start: state.head, count: n, next: { head: (state.head + n) % count, carry: want - n } };
}

// Side of the dust box around the camera, in scene units: small near the ground, large in deep space.
export function dustBoxSize(distFromEarthCentre) {
  if (!Number.isFinite(distFromEarthCentre)) return 0.35;
  return Math.min(30, Math.max(0.35, 0.6 * (distFromEarthCentre - 1)));
}

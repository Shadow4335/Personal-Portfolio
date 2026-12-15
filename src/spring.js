// Critically damped spring, solved exactly so a long frame and many short ones land in the same place.
// s = { x, v } is mutated. omega is the stiffness in 1/s: the settle time is roughly 4/omega.
export function springStep(s, target, dt, omega) {
  if (!(dt > 0) || !Number.isFinite(dt) || !Number.isFinite(target) || !Number.isFinite(omega)) return;
  const h = Math.min(dt, 0.1);
  const d = s.x - target;
  const e = Math.exp(-omega * h);
  const k = s.v + omega * d;
  s.x = target + (d + k * h) * e;
  s.v = (s.v - omega * k * h) * e;
}

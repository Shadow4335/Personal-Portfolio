// Depth pose for a card `a` places from the centre of the mission carousel (negative = left of it).
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const tidy = (x) => Math.round(x * 100) / 100 + 0; // + 0 turns -0 into 0

export function cardPose(a) {
  const n = Number.isFinite(a) ? clamp(a, -2, 2) : 0;
  const d = Math.abs(n);
  const past = Math.max(0, d - 0.5); // blur and veil start only once the layers have settled flat
  return {
    x: tidy(-clamp(n, -1, 1) * 140),            // tuck in behind the front card
    z: tidy(-d * 520),
    ry: tidy(-clamp(n, -1, 1) * 46),
    veil: tidy(clamp(past * 1.2, 0, 0.85)),
    blur: Math.round(Math.min(past * 5, 6) * 2) / 2, // half-pixel steps, so the filter is not redrawn every frame
    lift: tidy(Math.max(0, 1 - d / 0.5)),
  };
}

// How strongly each particle layer and the ISS model show at journey position t (0 hero ... 5 Pale Blue Dot).
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const fall = (t, a, b) => { const x = clamp01((t - a) / (b - a)); return 1 - x * x * (3 - 2 * x); }; // 1 before a, 0 after b

export function stageWeights(t) {
  if (!Number.isFinite(t)) return { dust: 0, sparkle: 0, trail: 0, iss: 0 };
  return { dust: fall(t, 1, 3), sparkle: fall(t, 2, 3.5), trail: fall(t, 1.3, 2.2), iss: fall(t, 1.3, 2.2) };
}

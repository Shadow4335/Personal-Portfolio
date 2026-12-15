// The ISS is far too small to see at true size, so it is drawn at a chosen length on screen.
export const ISS_TRUE_LEN = 109 / 6371000; // metres over Earth's radius, in scene units

// World length (Earth radii) that makes the model appear targetPx long at distance dist.
export function issLengthWorld({ dist, fovDeg, viewportPx, targetPx, minLen, maxLen }) {
  const len = 2 * dist * Math.tan((fovDeg * Math.PI) / 360) * (targetPx / viewportPx);
  return Number.isFinite(len) ? Math.min(maxLen, Math.max(minLen, len)) : minLen;
}

// Canvas size in CSS px, never below 1: a minimised window reports 0, which would make the camera aspect infinite.
const ok = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
export function viewportSize(clientW, clientH, innerW, innerH) {
  return { w: Math.max(1, ok(clientW) || ok(innerW)), h: Math.max(1, ok(clientH) || ok(innerH)) };
}

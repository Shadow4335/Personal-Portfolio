// ISS motion between position updates: rotate the last sample along its orbit plane.
export const ISS_RATE = (2 * Math.PI) / 5561; // rad/s, about 92.7 minutes per orbit

// p0 and normal are unit vectors; dtSeconds is clamped to [0, 120] (updates arrive every 5 to 30 s).
export function extrapolateIss(p0, normal, dtSeconds) {
  const dt = Number.isFinite(dtSeconds) ? Math.min(120, Math.max(0, dtSeconds)) : 0;
  const a = ISS_RATE * dt;
  const c = Math.cos(a), s = Math.sin(a);
  const [nx, ny, nz] = normal, [px, py, pz] = p0;
  const k = (nx * px + ny * py + nz * pz) * (1 - c);
  return [
    px * c + (ny * pz - nz * py) * s + nx * k,
    py * c + (nz * px - nx * pz) * s + ny * k,
    pz * c + (nx * py - ny * px) * s + nz * k,
  ];
}

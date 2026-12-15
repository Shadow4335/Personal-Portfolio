// The WebGL camera's matrices, packed for the WebGPU layer. Matrices are column-major, as in three's Matrix4.elements.
// Layout (36 floats): view 0..15, projection 16..31, camera position 32..34, pad 35.
export function packCamera(view, proj, camPos, out = new Float32Array(36)) {
  for (let i = 0; i < 16; i++) { out[i] = view[i]; out[16 + i] = proj[i]; }
  out[32] = camPos[0]; out[33] = camPos[1]; out[34] = camPos[2]; out[35] = 0;
  return out;
}

// projection * view, column-major
export function viewProjection(view, proj, out = new Float32Array(16)) {
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += proj[k * 4 + r] * view[c * 4 + k];
      out[c * 4 + r] = sum;
    }
  }
  return out;
}

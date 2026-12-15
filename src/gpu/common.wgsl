// Shared by every WebGPU shader. Pure module: no bindings, each entry shader declares its own.

// Matches packCamera() in camera-state.js: view, projection (three.js, with the lens shift baked in), position.
export struct Camera {
  view: mat4x4f,
  proj: mat4x4f,
  pos: vec4f,
}

// sun: unit vector toward the sun. xyz + 0.
export struct Sun {
  dir: vec4f,
}

// three.js projects depth to [-1, 1] (OpenGL); WebGPU wants [0, 1].
export fn to_clip(c: vec4f) -> vec4f {
  return vec4f(c.x, c.y, 0.5 * (c.z + c.w), c.w);
}

export fn world_to_clip(cam: Camera, p: vec3f) -> vec4f {
  return to_clip(cam.proj * (cam.view * vec4f(p, 1.0)));
}

// ACES filmic, the same curve three.js applies (ACESFilmicToneMapping, exposure folded in by the caller).
export fn aces(color: vec3f) -> vec3f {
  let c = color / 0.6; // three.js pre-scales by 1/0.6
  let a = mat3x3f(
    vec3f(0.59719, 0.07600, 0.02840),
    vec3f(0.35458, 0.90834, 0.13383),
    vec3f(0.04823, 0.01566, 0.83777),
  );
  let b = mat3x3f(
    vec3f(1.60475, -0.10208, -0.00327),
    vec3f(-0.53108, 1.10813, -0.07276),
    vec3f(-0.07367, -0.00605, 1.07602),
  );
  let v = a * c;
  let n = v * (v + 0.0245786) - 0.000090537;
  let d = v * (0.983729 * v + 0.4329510) + 0.238081;
  return clamp(b * (n / d), vec3f(0.0), vec3f(1.0));
}

export fn to_srgb(c: vec3f) -> vec3f {
  let lo = c * 12.92;
  let hi = 1.055 * pow(max(c, vec3f(0.0)), vec3f(1.0 / 2.4)) - 0.055;
  return select(hi, lo, c <= vec3f(0.0031308));
}

// Linear scene colour -> display colour, premultiplied by alpha for the canvas.
export fn present(linear: vec3f, exposure: f32, alpha: f32) -> vec4f {
  return vec4f(to_srgb(aces(linear * exposure)) * alpha, alpha);
}

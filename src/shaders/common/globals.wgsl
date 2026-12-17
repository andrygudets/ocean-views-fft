/* Общие uniform-параметры сцены. Поля — четвёрки float, чтобы разметка буфера была простой.
   a0 = (время, угол ветра, облачность, дно)
   a1 = (туман, пыль, опускание дна, под водой)
   a2 = (глубина камеры, Hs, порог обрушения, барашки)
   b0 = (L1, L2, N, FOAM_N)
   b1 = (uFoamK, фактура пены, рябь, сетка)
   b2 = (номер кадра, скорость ветра, 0, 0)
   b3 = (yaw0, phi, psiLo, psiHi) — радиальная сетка
   b4 = (hm, ax, az, 0) — радиальная сетка
   b5 = (RAD_COLS, RAD_ROWS, 0, 0)
   b6 = (точка зонда x, z, камера x, z) */
struct Globals {
  a0: vec4<f32>,
  a1: vec4<f32>,
  a2: vec4<f32>,
  sun: vec4<f32>,
  cam: vec4<f32>,
  vp0: vec4<f32>,
  vp1: vec4<f32>,
  vp2: vec4<f32>,
  vp3: vec4<f32>,
  f: vec4<f32>,
  r: vec4<f32>,
  u: vec4<f32>,
  b0: vec4<f32>,
  b1: vec4<f32>,
  b2: vec4<f32>,
  b3: vec4<f32>,
  b4: vec4<f32>,
  b5: vec4<f32>,
  b6: vec4<f32>,
};
@group(0) @binding(0) var<uniform> G: Globals;

fn mulVP(v: vec3<f32>) -> vec4<f32> {
  return mat4x4<f32>(G.vp0, G.vp1, G.vp2, G.vp3) * vec4<f32>(v, 1.0);
}

/* Along each view ray under water, at a third of the width and height of the frame: how much more or less light of the direct beam there is than on the mean (shafts of light
   from the waves, scene/sunmap.wgsl) and how much plankton. The ray goes to the flat surface, to the floor or to the range of sight:
   the values are smooth, the exact distance is taken by the passes that read them (common/underwater.wgsl).
   With the lamps of a host: how the water that they light glows, as light that is laid over the frame (scene/shaftcomp.frag). */

var<private> vUV: vec2f;
var<private> frag: vec4f;
/* 1 — with the glow of the water around the lamps; the chunks common/bend.wgsl and common/lamps.glsl then stand right here (js/scene/programs.js) */
const STEPS: i32 = 16;
const SHAFT_GAIN: f32 = 4.0;    /* a ray crosses many shafts, and their sum differs from the mean by ~5 %: amplified to what the eye notices (by eye) */
const SHAFT_FAR: f32 = 45.0;   /* farther the shafts merge into even light, m */
/* Light that the waves bring to a place in the water, to the mean: map T of the window win, its mean m0; x — where the beam enters flat water, De — depth for the map, D — depth of the place, way — the way of the
   beam in the water, move — how far x moves over half a step, b — scattering, t — distance from the eye, m */
fn waveFocus(T: texture_2d<f32>, win: vec4f, m0: vec4f, x: vec2f, De: f32, D: f32, way: f32, move_: f32, b: f32, t: f32) -> f32 {
  let q = (x - win.xy) / win.z; let qa = abs(q);
  let lod = log2(max(move_ / (2.0 * win.z * win.w), 1.0)); let l = clamp(log(max(De, 1.5) / 1.5) / 1.0986, 0.0, 3.0);
  let m = textureSampleLevel(T, wrapS, q * 0.5 + 0.5, lod) / m0; let w = max(1.0 - abs(vec4f(0.0, 1.0, 2.0, 3.0) - l), vec4f(0.0));
  let fade = min(D / 1.5, 1.0) * exp(-0.3 * b * way) * (1.0 - smoothstep(0.8, 1.0, max(qa.x, qa.y))) * (1.0 - smoothstep(0.6, 1.0, t / SHAFT_FAR));
  return max(1.0 + (dot(m, w) - 1.0) * fade * sea.rays, 0.0);
}
fn paint() {
  let d = normalize(cam.fwd + cam.right * vUV.x + cam.up * vUV.y);
  frag = vec4f(1.0);
  if (!rayStartsUnder(d)) { return; }
  var tE = sea.range; let mu = -sea.sunTr.y;
  if (d.y > 0.0) { tE = min(tE, cam.depth / max(d.y, 1e-4)); } else if (sea.bottom > 0.5) { tE = min(tE, max(cam.floorHere - cam.depth, 0.1) / max(-d.y, 1e-3)); }
  let tM = min(tE, SHAFT_FAR); let c = waterCt(0.5).g; let k = c * (1.0 - d.y / mu); let b = beamB().g;
  let jit = fract(52.9829189 * fract(dot(floor(pixel.xy), vec2f(0.06711056, 0.00583715))));
  let r0 = sea.sunTr.xz / mu; let lat = d.xz + d.y * r0;       /* the beam a ray point lies on moves by lat per metre of the ray */
  let rays = sea.rays > 0.0 && sea.sun.y > 0.0; let plk = sea.plkQ.z > 0.5 && sea.plkQ.x > 0.0;
  let mean = max(textureSampleLevel(sunT, wrapS, vec2f(0.5), 8.0), vec4f(0.02));
  var sC = 0.0; var sW = 0.0; var sP = 0.0; var sQ = 0.0;
  for (var i = 0; i < STEPS; i++){
    let u = (f32(i) + jit) / f32(STEPS); let t = tM * u * u; let dt = 2.0 * tM * u / f32(STEPS); var C = 1.0;
    let p = cam.eye + d * t;
    let D = max(cam.depth - d.y * t, 0.0);
    if (rays) { C = waveFocus(sunT, cam.sunWin, mean, p.xz - D * r0, D, D, D / mu, 0.5 * dt * length(lat), b, t); }
    let w = dt * exp(-k * t);
    sC += w * C; sW += w;
    if (plk && (i & 3) == 0){   /* the clouds of plankton are large: every fourth step is enough for them */
      let v = 4.0 * dt * exp(-c * t); var P = plkField(p.xz - cam.sway.xz, D, 0.1 * t);   /* the waves carry the clouds to and fro as they do the particles */
      P *= mix(1.0, 0.3 + 1.4 * vnoise3(vec3f((p.xz - cam.sway.xz - sea.plkSlow) / 13.0, (p.y + 60.0) / 1.7)), min(sea.plkQ.x, 1.0));
      sP += v * P; sQ += v;
    }
  }
  let rest = max(pathInt(vec3f(k), tE).g - pathInt(vec3f(k), tM).g, 0.0);
  frag.r = clamp(1.0 + ((sC + rest) / max(sW + rest, 1e-5) - 1.0) * SHAFT_GAIN, 0.0, 3.0);
  if (plk){
    let restP = max(pathInt(vec3f(c), tE).g - pathInt(vec3f(c), tM).g, 0.0);
    frag.g = (sP + restP) / max(sQ + restP, 1e-5);
  }
}
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f { pixel = at; vUV = 2.0 * at.xy / sea.shaftN - 1.0; paint(); return frag; }

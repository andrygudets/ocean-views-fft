/* Along each view ray under water, at a third of the width and height of the frame: how much more or less light of the direct beam there is than on the mean (shafts of light
   from the waves, scene/sunmap.wgsl) and how much plankton. The ray goes to the flat surface, to the floor or to the range of sight:
   the values are smooth, the exact distance is taken by the passes that read them (common/underwater.wgsl).
   With the lamps of a host: how the water that they light glows, as light that is laid over the frame (scene/shaftcomp.frag). */

var<private> vUV: vec2f;
var<private> frag: vec4f;
/* 1 — with the glow of the water around the lamps; the chunks common/bend.wgsl and common/lamps.glsl then stand right here (webgl/scene/programs.js) */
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
  let rays = sea.rays > 0.0 && sea.sun.y > 0.0;
  let mean = max(textureSampleLevel(sunT, wrapS, vec2f(0.5), 8.0), vec4f(0.02));
  var sC = 0.0; var sW = 0.0;
  for (var i = 0; i < STEPS; i++){
    let u = (f32(i) + jit) / f32(STEPS); let t = tM * u * u; let dt = 2.0 * tM * u / f32(STEPS); var C = 1.0;
    let p = cam.eye + d * t;
    let D = max(cam.depth - d.y * t, 0.0);
    if (rays) { C = waveFocus(sunT, cam.sunWin, mean, p.xz - D * r0, D, D, D / mu, 0.5 * dt * length(lat), b, t); }
    let w = dt * exp(-k * t);
    sC += w * C; sW += w;
  }
  let rest = max(pathInt(vec3f(k), tE).g - pathInt(vec3f(k), tM).g, 0.0);
  frag.r = clamp(1.0 + ((sC + rest) / max(sW + rest, 1e-5) - 1.0) * SHAFT_GAIN, 0.0, 3.0);
}
/* The clouds of plankton along the ray: their mean density from the eye to each of the three distances MURK (common/underwater.wgsl), weighed by what comes through the water. Neither the floor nor the surface ends the ray here: what stands in it takes the
   mean up to its own distance, or the water behind a rock would colour the rock, and by an edge that goes with the eye */
fn murkOn(d: vec3f, jit: f32) -> vec3f {
  let c = waterCt(0.5).g; var o = vec3f(1.0); var a = 0.0; var sP = 0.0; var sQ = 0.0;
  for (var k = 0; k < 3; k++){
    let dt = (MURK[k] - a) / 4.0;
    for (var i = 0; i < 4; i++){
      let t = a + (f32(i) + jit) * dt; let p = cam.eye + d * t; let v = dt * exp(-c * t);
      var P = plkField(p.xz - cam.sway.xz, max(cam.depth - d.y * t, 0.0), 0.1 * t);   /* the waves carry the clouds to and fro as they do the particles */
      P *= mix(1.0, 0.3 + 1.4 * mistNoise(vec3f((p.xz - cam.sway.xz - sea.plkSlow) / 13.0, (p.y + 60.0) / 1.7)), min(sea.plkQ.x, 1.0));
      sP += v * P; sQ += v;
    }
    o[k] = sP / max(sQ, 1e-6); a = MURK[k];
  }
  return o;
}
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f {
  pixel = at; vUV = 2.0 * at.xy / sea.shaftN - 1.0; paint(); let d = normalize(cam.fwd + cam.right * vUV.x + cam.up * vUV.y);
  if (sea.plkQ.z > 0.5 && sea.plkQ.x > 0.0 && rayStartsUnder(d)) { frag = vec4f(frag.r, murkOn(d, fract(52.9829189 * fract(dot(floor(at.xy), vec2f(0.06711056, 0.00583715)))))); }
  return frag;
}
/* The glow of the water around the lamps (lampFrom), into a target of its own: light to be laid over the frame (scene/shaftcomp.wgsl), a — the way on which half of it is gathered, m */
@group(0) @binding(AUTO) var lampT: texture_2d<f32>;   /* the light gathered by the waves around the eye, as sunT, for the lamps over the water */
const LAMP_STEPS: i32 = 12;
const LAMP_LENS: f32 = 0.15;    /* size of a lantern, m: a ray that passes nearer to a lamp in the water gets the light of one that passes so near, or a single pixel would flash */
/* Light that was scattered goes on and is scattered again, and the sum counts it anew at every such place: so it is divided by 1 + LAMP_AGAIN·b·way. Fitted to a Monte Carlo of a point lamp in even water, Henyey — Greenstein
   0.924, a, b_p and b_w of the Caribbean and of Surin, 5 and 15 m from the eye, 5°–60° off the lamp: green and blue within a factor of 1.4, without it up to 4 times too bright. Red is right at 5 m and about half at 15 m:
   sea.kdT takes more of it than the way of a beam does */
const LAMP_AGAIN: f32 = 0.4;
/* Light of lamp j that the water along the ray d scatters to the eye, up to tE metres of the way. mean — of the map lampT; plk — there are clouds of plankton; mid — the way on which half of that light is gathered, m.
   The steps are even in the angle at the point Q where the ray passes nearest to the lamp, or, under a lamp over the water, to the place on the surface below it: the light grows there as 1/r². The square puts more of them
   on the side of the eye, where the light comes toward it and the particles scatter the most. Between the steps the light is a straight line, so that the jitter of the steps does not show as grain */
fn lampGlow(j: i32, d: vec3f, tE: f32, jit: f32, mean: vec4f, plk: bool, mid: ptr<function, f32>) -> vec3f {
  let wet = lampC(j).a > 0.0; let waves = !wet && sea.rays > 0.0;
  let c = waterCt(0.5); let Q = (select(vec3f(lampP(j).x, cam.eye.y + cam.depth, lampP(j).z), lampP(j).xyz, wet)) - cam.eye; var sum = vec3f(0.0);
  let b = beamB().g; let t0 = dot(Q, d); let h = max(length(Q - d * t0), LAMP_LENS); let a0 = atan(-t0 / h); let a1 = atan((tE - t0) / h); var sS = 0.0; var sC = 0.0; var got: array<f32, LAMP_STEPS>;
  for (var i = 0; i < LAMP_STEPS; i++){
    let u = (f32(i) + jit) / f32(LAMP_STEPS); let s = h * tan(a0 + (a1 - a0) * u * u); let t = max(t0 + s, 0.0); let r2 = h * h + s * s; let dt = 2.0 * u * (a1 - a0) * r2 / (h * f32(LAMP_STEPS));
    let p = cam.eye + d * t; var l: vec3f; var E: vec3f;
    let D = max(cam.depth - d.y * t, 1e-3); var C = 1.0; var way: f32;   /* way — of the light in the water */
    if (wet){
      let v = lampP(j).xyz - p;
      E = lampRayBy(j, p, D, 0.0, &l, &way) * min(max(dot(v, v), 1e-4) / r2, 1.0);
      l = d * (-s / sqrt(r2));   /* only the angle to the ray counts below */
    } else {
      /* the beam of a lamp is broken at flat water: x — its horizontal way in the air, ci, ct — its cosines in the air and in the water */
      let v = p.xz - lampP(j).xz;
      let A = max(-lampC(j).a, 0.01); let z = max(D, 0.01); let L = length(v); let x = bendAir(L, A, z); let ci = A / sqrt(x * x + A * A); let ct = sqrt(1.0 - 0.5625 * (1.0 - ci * ci)); var far: f32;
      E = lampRayBy(j, p, D, x, &l, &far);
      way = z / ct;
      if (waves){
        /* The bundle spreads: from the surface to the depth wide times along the beam's own plane and 1 / k times across it; x / L has a limit under the lamp. The map is of parallel light that comes from above: the
           spread makes the depth for it less, the tilt of the beam more, for the waves turn it by 1 − 0.75·ci/ct and not by 0.25 */
        let r = ci / ct; let wide = 1.0 + 0.75 * z / A * r * r * r; let k = select(1.0 / (1.0 + 0.75 * z / A), x / L, L > 0.01);
        let e = v / max(L, 1e-4); let go = vec2f((dot(d.xz, e) + d.y * sqrt(1.0 - ct * ct) / ct) / wide, (d.x * e.y - d.z * e.x) * k);   /* the entry moves so per metre of the ray */
        C = waveFocus(lampT, cam.lampWin, mean, lampP(j).xz + v * k, z * sqrt(k / wide) * (1.0 - 0.75 * r) / (0.25 * ct), D, way, 0.5 * dt * length(go), b, t);
      }
    }
    /* the density of the clouds, as in the sum of main: change them together */
    if (plk) { gPlk = plkField(p.xz - cam.sway.xz, D, 0.1 * t) * mix(1.0, 0.3 + 1.4 * mistNoise(vec3f((p.xz - cam.sway.xz - sea.plkSlow) / 13.0, (p.y + 60.0) / 1.7)), min(sea.plkQ.x, 1.0)); }
    let tau = b * (t + way);
    let w = dt * exp(-c * t) * beamB() * beamPhase(d, -l, tau) / (1.0 + LAMP_AGAIN * tau) * E;   /* without the window of the range: that is for a matte surface */
    got[i] = dot(w, vec3f(1.0));   /* all the colours together: a lamp may have no green */
    let part = select(select(1.0, 1.5 - jit, i == LAMP_STEPS - 1), 0.5 + 0.5 * jit, i == 0);   /* the ends of the ray belong to the first and to the last step */
    sum += w * part; sS += got[i] * part; sC += got[i] * part * C;
  }
  gPlk = 1.0;
  var n = 0.0; var g = 0.0; var last = 0.0;
  for (var i = 0; i <= LAMP_STEPS; i++){   /* from step to step, first from the eye and at last to the end of the ray */
    let next = got[min(i, LAMP_STEPS - 1)]; let wide = select(select(1.0, 1.0 - jit, i == LAMP_STEPS), jit, i == 0); let q = 0.5 * (last + next) * wide;
    if (q > 0.0 && g + q >= 0.5 * sS){ n += wide * (0.5 * sS - g) / q; break; }
    g += q; n += wide; last = next;
  }
  n /= f32(LAMP_STEPS);
  (*mid) = max(t0 + h * tan(a0 + (a1 - a0) * n * n), 0.0);
  /* the waves only shift the light: with the slider of the shafts at −1, and on a flat sea, the even part stays */
  let r = select(1.0, clamp(1.0 + (sC / max(sS, 1e-20) - 1.0) * SHAFT_GAIN, 0.0, 3.0), waves);
  return sum * max(1.0 + (r - 1.0) * min(sea.rays, 1.0), 0.0);
}
@fragment fn fsGlow(@builtin(position) at: vec4f) -> @location(0) vec4f {
  pixel = at; vUV = 2.0 * at.xy / sea.shaftN - 1.0; lampFrom = 2 * LAMPS_MAX;
  let d = normalize(cam.fwd + cam.right * vUV.x + cam.up * vUV.y); var fragL = vec4f(0.0);
  if (!rayStartsUnder(d)) { return fragL; }
  let plk = sea.plkQ.x > 0.0; let jit = fract(52.9829189 * fract(dot(at.xy, vec2f(0.06711056, 0.00583715)))); var tE = sea.range;
  if (d.y > 0.0) { tE = min(tE, cam.depth / max(d.y, 1e-4)); } else if (sea.bottom > 0.5) { tE = min(tE, max(cam.floorHere - cam.depth, 0.1) / max(-d.y, 1e-3)); }
  var meanL: vec4f; if (sea.rays > 0.0) { meanL = max(textureSampleLevel(lampT, wrapS, vec2f(0.5), 8.0), vec4f(0.02)); } else { meanL = vec4f(1.0); }
  var sum = vec3f(0.0);
  var whole = 0.0; var way = 0.0;   /* of several lamps the way is the mean by their light */
  for (var j = 0; j < lampN(); j++){
    var mid: f32;
    let L = lampGlow(j, d, tE, jit, meanL, plk, &mid);
    let w = dot(L, vec3f(1.0));
    sum += L; whole += w; way += w * mid;
  }
  fragL = vec4f(sum * sea.scatK, way / max(whole, 1e-20));
  return fragL;
}

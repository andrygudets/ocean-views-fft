/* the ray ends on the water, by the heights of the coarse and the middle cascade (heightsT): waves below 7 m do not matter for haze */

var<private> vUV: vec2f;
var<private> frag: vec4f;

/* Spray fog: volumetric sea spray haze plumes, a ray from the camera at half resolution.
   The layer (sprayWay, common/spray.wgsl), SPRAY_STEPS steps with jitter by pixel and frame.
   Output — premultiplied alpha (colour already after tone mapping, alpha = 1 - transmittance). */
const G_HG: f32 = 0.6;                 /* Henyey — Greenstein: strong glow towards the sun */

/* haze density at point p above water of height h: sea spray haze plumes */
fn fogDens(p: vec3f, h: f32) -> f32 {
  let rho = plumeDens(p, h);
  if (!(rho > 0.0)) { return 0.0; }
  /* torn strands: volumetric noise of two levels, drifts along the wind */
  let wd = vec2f(cos(sea.windAng), sin(sea.windAng));
  let q = (p + vec3f(sea.org.x, 0.0, sea.org.y) - vec3f(wd.x, 0.0, wd.y) * (0.6 * sea.speed * sea.time)) * 0.45;
  let nz = 0.65 * mistNoise(q) + 0.35 * mistNoise(q * 2.3 + 7.1);
  return rho * smoothstep(0.3, 0.7, nz);
}
fn paint() {
  let d = normalize(cam.fwd + cam.right * vUV.x + cam.up * vUV.y);
  if (rayStartsUnder(d)){ frag = vec4f(0.0); return; }   /* the ray starts under water: no spray is visible */
  let way = sprayWay(cam.eye.y, d.y, sea.hs);
  let t0 = way.x; let t1 = way.y;
  if (t1 <= t0){ frag = vec4f(0.0); return; }
  let jit = hash21(pixel.xy + vec2f(mod1(sea.jit, 64.0) * 37.0, mod1(sea.jit, 64.0) * 11.0));
  let dt = (t1 - t0) / f32(SPRAY_STEPS);
  /* Where plumes are rare, they alone are looked for first: a step without one adds nothing, and the height of the water at it, two fetches of the three, is not asked. last — how many steps there are to the last plume */
  var last = SPRAY_STEPS;
  if (sea.rare > 0.5){
    last = 0;
    for (var i = 0; i < SPRAY_STEPS; i++) { if (plumeSample(plumeT, (cam.eye + d * (t0 + (f32(i) + jit) * dt)).xz / TILE1_M).r >= 1e-3) { last = i + 1; } }
    if (last == 0){ frag = vec4f(0.0); return; }
  }
  let cosT = dot(d, sea.sun);
  let phase = (1.0 - G_HG * G_HG) / pow(1.0 + G_HG * G_HG - 2.0 * G_HG * cosT, 1.5);   /* 1 — isotropic */
  let sunC = sea.sunE;
  let amb = skySun(vec3f(0.0, 1.0, 0.0), sea.sun) * 0.6;       /* diffuse sky light from above */
  var T = 1.0;
  var L = vec3f(0.0);
  for (var i = 0; i < last; i++){
    let t = t0 + (f32(i) + jit) * dt;
    let p = cam.eye + d * t;
    let h = waterH(heightsT, p.xz, dt);
    if (p.y < h) { break; }                                       /* the ray has reached the water */
    let fade = sprayFade(t);
    let rho = fogDens(p, h) * fade;
    if (!(rho >= 1e-4)) { continue; }
    /* cheap self-shadow: density 1.5 m towards the sun */
    let sh = exp(-SIGMA * fogDens(p + sea.sun * 1.5, h) * fade * 1.5);
    let tr = exp(-SIGMA * rho * dt);
    L += T * (1.0 - tr) * (sunC * phase * sh + amb);
    T *= tr;
    if (T < 0.02) { break; }
  }
  let al = 1.0 - T;
  if (!(al > 1e-4) || !(al <= 1.0)){ frag = vec4f(0.0); return; }
  var col = toneCurve(L / al);   /* always as on the screen: linear brightness does not fit into 8 bits */
  col = select(vec3f(0.0), col, (col >= vec3f(0.0)));
  col = min(col, vec3f(1.0));
  frag = vec4f(col * al, al);
}
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f { pixel = at; vUV = 2.0 * at.xy / sea.fogN - 1.0; paint(); return frag; }

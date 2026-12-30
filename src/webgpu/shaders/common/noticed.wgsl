/* What the eye notices: the whole rule, for all who draw (webgpu/scene). Its numbers stand in common/noticed.js, for the processor it is written in common/scene/sight.js. No other shader has a threshold of its own.
   A difference is noticed when it is 1 % of the luminance and changes the screen by 2/255, or when it is another tint: 8 % of one colour and 2/255 of it on the screen. leastOver, stepOver and tintOver of common/scene/sight.js are copies: change them
   together. For a thing in the water it goes so:
     contrast — by how much the sides of the object that the eye sees, each in the light it is drawn in (sideLight, common/scene/frame.js) and in that of the lamps of the host, differ from what is behind it there, after the real water
       along the ray (scene/watermap.wgsl), by the law of the picture; over all the light that comes from that place: the reflected sky, the water, the haze, the flying spray;
     smear — the slopes finer than the image spread an image of size W over S, S² = W² + 2π·smear², and it pales as many times as its area grows;
     blur — the particles of the water scatter a part of the light of the object to aside, and the smaller it is and the longer the way in the water, the less of its contrast is left (imageKeep). So do they in the picture
       (scene/watersurface.wgsl, softOf; webgl/scene/soften.js);
     threshold — that of the eye, by luminance or as another tint, for a small spot of S pixels 1 + (SPOT_SMALL/S)² times higher: the smaller, the stronger it must be. A chaos of rays so raises the smallest size
       that is seen;
     motley — the water differs from place to place by itself, by its waves, glints and foam, and a spot weaker than that is lost among them.
   Needs common/tone.wgsl, for a detail common/keep.wgsl. What a program does not ask for is left out of it (webgpu/engine/programs.js) */
const SEE_MIN: f32 = ${SIGHT_LEAST}; const SEE_TINT: f32 = ${SIGHT_TINT}; const SEE_STEP: f32 = ${SIGHT_STEP};
const LUMA: vec3f = vec3f(${SIGHT_LUMA}); const LAMP_WHITE: f32 = ${LAMP_WHITE};
const SPOT_PIXELS: f32 = ${SPOT_PIXELS}; const SPOT_SMALL: f32 = ${SPOT_SMALL}; const SPOT_RIPPLE: f32 = ${SPOT_RIPPLE}; const SPOT_GLINT: f32 = ${SPOT_GLINT}; const SPOT_FOAM: f32 = ${SPOT_FOAM}; const SPOT_EASE: f32 = ${SPOT_EASE}; const SPOT_WHOLE: f32 = ${SPOT_WHOLE}; const SPOT_LEAST: f32 = ${SPOT_LEAST};
const DETAIL_INNER: f32 = ${DETAIL_INNER}; const DETAIL_EDGE: f32 = ${DETAIL_EDGE}; const DETAIL_OUTLINE: f32 = ${DETAIL_OUTLINE}; const DETAIL_WATER: f32 = ${DETAIL_WATER};

/* 1. The threshold */
fn stepOver(L: f32) -> f32 { let d = SEE_MIN * max(L, 1e-7); return d * SEE_STEP / max(toneCurve(vec3f(L + d)).r - toneCurve(vec3f(L)).r, 1e-9); }   /* what changes the screen by 2/255 over the brightness L */
fn leastOver(L: f32) -> f32 { return max(SEE_MIN * L, stepOver(L)); }    /* the least that is noticed over the luminance L */
fn tintOver(L: f32) -> f32 { return max(SEE_TINT * L, stepOver(L)); }    /* the least change of one colour, L of it, that is noticed as another tint */
/* The path of the sun or the moon hides what is under the water where it is dense. While a pixel, px metres of the water, is small against the ripples, 1.5–40 cm, they break the path into single sparkles, and one sees between them; as
   the pixel grows to the longest ones, the sparkles merge into an even light: 0 — sparkles, 1 — even light */
fn pathDense(px: f32) -> f32 { return smoothstep(0.05, 0.4, px); }
/* How many times above the threshold the light x is, added to the brightness there */
fn addedTimes(x: vec3f, there: vec3f) -> f32 { return min(dot(LUMA, x) / (SEE_MIN * dot(LUMA, there)), dot(LUMA, toneCurve(there + x) - toneCurve(there)) / SEE_STEP); }
/* Does the light x change a colour of the screen over the brightness there at all */
fn stepsOver(x: vec3f, there: vec3f) -> bool { return most(toneCurve(there + x) - toneCurve(there)) >= SEE_STEP; }

/* 2. How far along a ray, by a limit counted on the processor */
/* Metres of a ray with the vertical part y to which something is seen, by its limit l; q — logarithm of what the surface leaves of the contrast; k — loss of the image here to that of the mean water */
fn seenTo(l: vec3f, q: f32, k: f32, y: f32) -> f32 { return max((l.x + q) / (l.y * k + l.z * abs(y)), 0.0); }
/* What of it is left at way metres: all up to 0.8 of the limit far, nothing from the limit on */
fn seenAt(way: f32, far: f32) -> f32 { return smoothstep(0.0, 1.0, (far - way) / max(0.2 * far, 1e-3)); }

/* 3. What the water does by itself */
fn schlick(c: f32) -> f32 { let f = 1.0 - clamp(c, 0.0, 1.0); return 0.02 + 0.98 * f * f * f * f * f; }
fn rough(c: f32, sig: f32) -> f32 { return 0.02 + 0.98 * pow(1.0 - clamp(c, 0.0, 1.0), 5.0 * exp(-2.69 * sig)) / (1.0 + 22.7 * sig * sqrt(sig)); }   /* as in water.wgsl */
/* Slope variance of the waves of the FFT shorter than a thing side metres large (sea.lostVar) */
fn lostAt(side: f32) -> f32 {
  let lm = clamp(log2(max(side * sea.lostK, 1e-4) / 0.05), 0.0, 15.0);
  let li = i32(lm);
  return mix(lostVar(li), lostVar(min(li + 1, 15)), lm - f32(li));
}
/* Slope variance of all the waves shorter than l, m: those of the FFT and the ripples, 1.5–40 cm, equal per octave */
fn slopesBelow(l: f32) -> f32 { return lostAt(0.5 * l / sea.lostK) + sea.ripR * clamp(log2(max(l, 1e-3) / 0.015) / 4.74, 0.0, 1.0); }
/* Glint of the sun on water whose mean slope is m and whose finer slopes have the variance a: the same lobe as in watersurface.wgsl. w — density of the slopes that shine, Gaussian, for the sparkles */
fn glintAt(V: vec3f, m: vec2f, a0: f32) -> vec4f {
  if (sea.sun.y <= 0.0) { return vec4f(0.0); }
  return glintOn(V, normalize(vec3f(-m.x, 1.0, -m.y)), a0);
}
/* The same on water with the normal N */
fn glintOn(V: vec3f, N: vec3f, a0: f32) -> vec4f {
  var a = a0; let h = normalize(V + sea.sun); let x = cross(N, h);
  a = min(a + 0.0005, 0.5);
  let s2 = dot(x, x); let g = a / (a * (1.0 - s2) + s2); let nl = max(dot(N, sea.sun), 1e-3); let nv = max(dot(N, V), 1e-3);
  return vec4f(sea.sunB * schlick(dot(h, V)) * g * g / (3.1416 * a) * nl * 0.5 / (nl * sqrt(nv * nv * (1.0 - a) + a) + nv * sqrt(nl * nl * (1.0 - a) + a)), exp(-s2 / (max(1.0 - s2, 1e-4) * a)) / (3.1416 * a));
}
/* The light of a place of the water, before the haze: all of it; the part that comes from under the surface; that of the path of the sun or the moon; the share of the foam */
struct Place { all: vec3f, inside: vec3f, glint: vec3f, foam: f32, }
/* How motley the water is for one who looks for a spot D metres large on it, by colours: how much the brightness of such a spot differs from that of the water around it. The law stands at SPOT_RIPPLE in common/noticed.js */
fn motley(p: Place, D: f32) -> vec3f {
  let all = max(p.all, vec3f(1e-7)); let mirror = clamp(1.0 - p.inside / all, vec3f(0.0), vec3f(1.0)); let glint = SPOT_GLINT * p.glint / all;
  return all * sqrt((SPOT_RIPPLE * SPOT_RIPPLE * mirror + glint * glint) * inverseSqrt(max(D, 1e-3)) + SPOT_FOAM * SPOT_FOAM * p.foam * (1.0 - p.foam));
}
/* Size on the water of a spot of q pixels, m, the mean of its two sides: s0 — the way to it, ci — cosine of the ray to the vertical */
fn sizeOn(s0: f32, ci: f32, q: vec2f) -> f32 { return s0 * sea.pixAng * sqrt(q.x * q.y / max(ci, 0.02)); }

/* 4. A spot: is it seen */
fn most(a: vec3f) -> f32 { return max(a.r, max(a.g, a.b)); }
/* w — size of the image, b — smear on each axis, thin — thickness of a thin object: all in pixels. Returns the sides of the spot and what is left of the contrast in it; 0 — thinner than a pixel */
fn spotOf(w: vec2f, b: vec2f, thin: f32) -> vec3f {
  if (thin > 0.0){
    let m = min(b.x, b.y); let t = max(sqrt(thin * thin + 6.2832 * m * m), 1.0);
    return vec3f(t, max(w.x, w.y), thin / t);
  }
  if (min(w.x, w.y) < 1.0) { return vec3f(max(w, vec2f(0.01)), 0.0); }
  let S = sqrt(w * w + 6.2832 * b * b);
  return vec3f(S, w.x * w.y / (S.x * S.y));
}
/* Times above the threshold, by luminance or as another tint, whichever is more: x — by how much the spot differs from what is behind it, there — all the light of that place, q — of spotOf, v — how motley the water is for a spot
   of this size (motley); all of them brightness on the way to the screen, by colours */
fn judge(x0: vec3f, there: vec3f, q: vec3f, v: vec3f) -> f32 {
  var x = x0;
  let small = 1.0 + SPOT_SMALL * SPOT_SMALL / (q.x * q.y);
  let t = small * vec3f(tintOver(there.r), tintOver(there.g), tintOver(there.b));
  x *= q.z;
  return max(dot(LUMA, x) / length(vec2f(small * leastOver(dot(LUMA, there)), dot(LUMA, v))), most(x / sqrt(t * t + v * v)));
}
/* How large a thing is drawn that is so many times above the threshold: it comes and goes without a jump */
fn drawnAs(times: f32) -> f32 { return mix(SPOT_LEAST, 1.0, smoothstep(1.0, SPOT_WHOLE, times)); }

/* 5. A detail: the smallest one that is seen */
/* By how much a detail differs: inner — brightness of the thing itself, diff — its difference from what is behind it */
fn detailDiff(inner: vec3f, diff: vec3f) -> vec3f { return DETAIL_INNER * inner + DETAIL_EDGE * diff; }
/* The same for a thing seen straight, near metres away, by its place alone: a pixel, and more where the water takes the light and blurs */
fn detailStraight(near: f32, wet: bool, under: bool) -> f32 { return sea.pixAng * near / sqrt(select(1.0, max(exp(-sea.lossLeast * near), 0.03), under)) * min(exp(select(0.0, 0.785, wet) * sea.seen[2].x * near), 6.0); }
/* The detail that a thing of the size size is drawn with: q — times above the threshold, way, the smallest detail that is noticed */
fn coarse(q: vec3f, size: f32) -> f32 { return select(q.z, min(q.z, DETAIL_OUTLINE * size), q.x >= 2.0); }
/* The smallest detail of an object that is still noticed, m: by it the host draws the object coarser (webgl/scene/objects.js). The same judge as for the whole of it, so all that hides the object hides its details too: the light at its depth and of the
   lamps, the water with all that floats in it, the reflection, the glints, the foam, the spray and the haze. x — by how much a large detail would differ from what is around it, there — all the light of that place, v — how motley the water is,
   pixel — m that a pixel takes on the object, b — smear on each axis, pixels, wet — way in the water, m, shrunk — size of the image of a metre there for the blur of the water, size — of the object, m. None is noticed — the size itself */
fn detailOf(x: vec3f, there: vec3f, v: vec3f, pixel: f32, b: vec2f, wet: f32, shrunk: f32, size: f32) -> f32 {
  var lo = log2(pixel); var hi = log2(max(size, 1.01 * pixel));
  for (var i = 0; i < 8; i++){
    let m = select(0.5 * (lo + hi), hi, i == 0); let D = exp2(m);
    let seen = judge(select(x, x * imageKeep(sea.seen[2].x, wet, D * shrunk), wet > 0.0), there, spotOf(vec2f(max(D / pixel, 1.0)), b, 0.0), v) >= 1.0;
    if (i == 0){ if (!seen) { return size; } } else if (seen) { hi = m; } else { lo = m; }
  }
  return exp2(hi);
}
/* The same for an object in the water seen from the air, where the angle at which the ray meets the surface decides. s0, s — the way in the air and in the water, m, ci, ct — cosines of
   the ray to the vertical there, place — for motley, e — what the air leaves.
     size — across a detail takes the angle D / way; up and down the refraction squeezes it: J — m of the ground for a radian of the tilt of the view;
     smear — not only by the waves that a pixel hides: all those shorter than the detail, D · s0 / way on the surface, twice for the half that rises, tear its image. A tilt of the surface turns the ray the more, the lower the view;
     motley — the detail is lost among the ripples, the glints and the foam, as the whole object is.
   Checked by a model with real rays through waves and by frames where one rock was drawn coarser */
fn detailAir(x: vec3f, there: vec3f, s0: f32, s: f32, ci: f32, ct: f32, size: f32, place: Place, e: f32) -> f32 {
  let tot = s0 + s; let J = s0 / ci + s * ci / (1.33 * ct * ct * ct); let pixel = tot * sea.pixAng; var lo = log2(pixel); var hi = log2(max(size, 1.01 * pixel));
  let turn = vec2f(abs(ct - 0.75 * ci) / tot, abs(1.0 - 0.75 * ci / ct) / (ct * J)) * s / sea.pixAng;
  for (var i = 0; i < 8; i++){
    let m = select(0.5 * (lo + hi), hi, i == 0); let D = exp2(m);
    let w = vec2f(D / tot, D / (ct * J)) / sea.pixAng; let b = sqrt(0.5 * slopesBelow(2.0 * s0 * max(D / tot, sea.pixAng / ci))) * turn; let S = max(sqrt(w * w + 6.2832 * b * b), vec2f(1.0));
    let seen = judge(x * imageKeep(sea.seen[2].x, s, D), there, vec3f(S, w.x * w.y / (S.x * S.y)), motley(place, sizeOn(s0, ci, S)) * e) >= 1.0;
    if (i == 0){ if (!seen) { return size; } } else if (seen) { hi = m; } else { lo = m; }
  }
  return exp2(hi);
}

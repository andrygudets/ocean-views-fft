/* What the eye notices, the second half of the rule (the first: common/noticed.glsl): what the water does by itself, a spot on it, the smallest detail. For whoever judges things (scene/objsee.frag). The twin of parts 3–5 of webgpu/shaders/common/noticed.wgsl:
   change them together; the numbers stand in common/noticed.js. Here the rule is in two files, for the uniforms of this one would stand twice in scene/nodes.frag */
uniform float uPixAng, uRipR, uLostK, uLostVar[16];   /* angle of a pixel; slope variance of the ripples; what a thing hides of the waves of the FFT, by its size */
uniform vec3 uSun, uSunB;                    /* direction of the light and its direct beam */
uniform float uScatB;                        /* scattering of the particles of the mean water, green, 1/m */
const float SPOT_PIXELS = float(${SPOT_PIXELS}), SPOT_SMALL = float(${SPOT_SMALL}), SPOT_RIPPLE = float(${SPOT_RIPPLE}), SPOT_GLINT = float(${SPOT_GLINT}), SPOT_FOAM = float(${SPOT_FOAM}), SPOT_EASE = float(${SPOT_EASE});
const float DETAIL_INNER = float(${DETAIL_INNER}), DETAIL_EDGE = float(${DETAIL_EDGE});

/* 3. What the water does by itself */
float rough(float c, float sig){ return 0.02 + 0.98 * pow(1.0 - clamp(c, 0.0, 1.0), 5.0 * exp(-2.69 * sig)) / (1.0 + 22.7 * sig * sqrt(sig)); }   /* as in water.frag */
/* Slope variance of the waves of the FFT shorter than a thing side metres large */
float lostAt(float side){
  float lm = clamp(log2(max(side * uLostK, 1e-4) / 0.05), 0.0, 15.0);
  int li = int(lm);
  return mix(uLostVar[li], uLostVar[min(li + 1, 15)], lm - float(li));
}
/* Slope variance of all the waves shorter than l, m: those of the FFT and the ripples, 1.5–40 cm, equal per octave */
float slopesBelow(float l){ return lostAt(0.5 * l / uLostK) + uRipR * clamp(log2(max(l, 1e-3) / 0.015) / 4.74, 0.0, 1.0); }
/* Glint of the sun on water with the normal N whose finer slopes have the variance a: the same lobe as in watersurface.glsl */
vec3 glintOn(vec3 V, vec3 N, float a){
  if (uSun.y <= 0.0) return vec3(0.0);
  vec3 h = normalize(V + uSun), x = cross(N, h);
  a = min(a + 0.0005, 0.5);
  float s2 = dot(x, x), g = a / (a * (1.0 - s2) + s2), nl = max(dot(N, uSun), 1e-3), nv = max(dot(N, V), 1e-3);
  return uSunB * schlick(dot(h, V)) * g * g / (3.1416 * a) * nl * 0.5 / (nl * sqrt(nv * nv * (1.0 - a) + a) + nv * sqrt(nl * nl * (1.0 - a) + a));
}
/* The light of a place of the water, before the haze: all of it; the part that comes from under the surface; that of the path of the sun or the moon; the share of the foam */
struct Place { vec3 all, inside, glint; float foam; };
/* How motley the water is for one who looks for a spot D metres large on it, by colours: how much the brightness of such a spot differs from that of the water around it. The law stands at SPOT_RIPPLE in common/noticed.js */
vec3 motley(Place p, float D){
  vec3 all = max(p.all, vec3(1e-7)), mirror = clamp(1.0 - p.inside / all, 0.0, 1.0), glint = SPOT_GLINT * p.glint / all;
  return all * sqrt((SPOT_RIPPLE * SPOT_RIPPLE * mirror + glint * glint) * inversesqrt(max(D, 1e-3)) + SPOT_FOAM * SPOT_FOAM * p.foam * (1.0 - p.foam));
}
/* Size on the water of a spot of q pixels, m, the mean of its two sides: s0 — the way to it, ci — cosine of the ray to the vertical */
float sizeOn(float s0, float ci, vec2 q){ return s0 * uPixAng * sqrt(q.x * q.y / max(ci, 0.02)); }
/* Share of the contrast of a detail of D metres that s metres of water leave: a copy of imageKeep of common/lighting.glsl, change them together */
float imageKeep(float b, float s, float D){
  float t = max(b * s, 1e-6), sharp = exp(-t), th = min(atan(0.5 * D, s) * sqrt(3.0 / max(t, 1.0)), 3.14159265);
  return sharp + (1.0 - sharp) / (1.0 + pow(0.06 / th, 0.9));
}

/* 4. A spot: is it seen */
float most(vec3 a){ return max(a.r, max(a.g, a.b)); }
/* w — size of the image, b — smear on each axis, thin — thickness of a thin object: all in pixels. Returns the sides of the spot and what is left of the contrast in it; 0 — thinner than a pixel */
vec3 spotOf(vec2 w, vec2 b, float thin){
  if (thin > 0.0){
    float m = min(b.x, b.y), t = max(sqrt(thin * thin + 6.2832 * m * m), 1.0);
    return vec3(t, max(w.x, w.y), thin / t);
  }
  if (min(w.x, w.y) < 1.0) return vec3(max(w, vec2(0.01)), 0.0);
  vec2 S = sqrt(w * w + 6.2832 * b * b);
  return vec3(S, w.x * w.y / (S.x * S.y));
}
/* Times above the threshold, by luminance or as another tint, whichever is more: x — by how much the spot differs from what is behind it, there — all the light of that place, q — of spotOf, v — how motley the water is for a spot
   of this size (motley); all of them brightness on the way to the screen, by colours */
float judge(vec3 x, vec3 there, vec3 q, vec3 v){
  float small = 1.0 + SPOT_SMALL * SPOT_SMALL / (q.x * q.y);
  vec3 t = small * vec3(tintOver(there.r), tintOver(there.g), tintOver(there.b));
  x *= q.z;
  return max(dot(LUMA, x) / length(vec2(small * leastOver(dot(LUMA, there)), dot(LUMA, v))), most(x / sqrt(t * t + v * v)));
}

/* 5. A detail: the smallest one that is seen */
/* By how much a detail differs: inner — brightness of the thing itself, diff — its difference from what is behind it */
vec3 detailDiff(vec3 inner, vec3 diff){ return DETAIL_INNER * inner + DETAIL_EDGE * diff; }
/* The smallest detail of a thing that is still noticed, m: by it the thing is drawn coarser (webgl/scene/objects.js). The same judge as for the whole of it, so all that hides the thing hides its details too: the light at its depth and of the
   lamps, the water with all that floats in it, the reflection, the glints, the foam, the spray and the haze. x — by how much a large detail would differ from what is around it, there — all the light of that place, v — how motley the water is,
   pixel — m that a pixel takes on the thing, b — smear on each axis, pixels, wet — way in the water, m, shrunk — size of the image of a metre there for the blur of the water, size — of the thing, m. None is noticed — the size itself */
float detailOf(vec3 x, vec3 there, vec3 v, float pixel, vec2 b, float wet, float shrunk, float size){
  float lo = log2(pixel), hi = log2(max(size, 1.01 * pixel));
  for (int i = 0; i < 8; i++){
    float m = i == 0 ? hi : 0.5 * (lo + hi), D = exp2(m);
    bool seen = judge(wet > 0.0 ? x * imageKeep(uScatB, wet, D * shrunk) : x, there, spotOf(vec2(max(D / pixel, 1.0)), b, 0.0), v) >= 1.0;
    if (i == 0){ if (!seen) return size; } else if (seen) hi = m; else lo = m;
  }
  return exp2(hi);
}
/* The same for a thing in the water seen from the air, where the angle at which the ray meets the surface decides. s0, s — the way in the air and in the water, m, ci, ct — cosines of the ray to the vertical there, place — for motley, e — what the air leaves.
     size — across a detail takes the angle D / way; up and down the refraction squeezes it: J — m of the ground for a radian of the tilt of the view;
     smear — not only by the waves that a pixel hides: all those shorter than the detail, D · s0 / way on the surface, twice for the half that rises, tear its image. A tilt of the surface turns the ray the more, the lower the view;
     motley — the detail is lost among the ripples, the glints and the foam, as the whole thing is.
   Checked by a model with real rays through waves and by frames where one rock was drawn coarser */
float detailAir(vec3 x, vec3 there, float s0, float s, float ci, float ct, float size, Place place, float e){
  float tot = s0 + s, J = s0 / ci + s * ci / (1.33 * ct * ct * ct), pixel = tot * uPixAng, lo = log2(pixel), hi = log2(max(size, 1.01 * pixel));
  vec2 turn = vec2(abs(ct - 0.75 * ci) / tot, abs(1.0 - 0.75 * ci / ct) / (ct * J)) * s / uPixAng;
  for (int i = 0; i < 8; i++){
    float m = i == 0 ? hi : 0.5 * (lo + hi), D = exp2(m);
    vec2 w = vec2(D / tot, D / (ct * J)) / uPixAng, b = sqrt(0.5 * slopesBelow(2.0 * s0 * max(D / tot, uPixAng / ci))) * turn, S = max(sqrt(w * w + 6.2832 * b * b), vec2(1.0));
    bool seen = judge(x * imageKeep(uScatB, s, D), there, vec3(S, w.x * w.y / (S.x * S.y)), motley(place, sizeOn(s0, ci, S)) * e) >= 1.0;
    if (i == 0){ if (!seen) return size; } else if (seen) hi = m; else lo = m;
  }
  return exp2(hi);
}

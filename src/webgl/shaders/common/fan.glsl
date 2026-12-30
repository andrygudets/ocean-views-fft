/* The mesh of the water in the frame (common/scene/radial.js): place in the mesh q, both from 0 to 1 — from the left edge of the frame to the right one, from the near edge to the far one — to a point of
   the mean level of the sea and back; there the water of the node comes after the shift by the waves (fanRest). A row is an angle th around the axis that goes across the view, 0 — the horizon ahead, π/2 — straight down, more — behind; so the rows are horizontal lines of the
   screen at any tilt of the camera, and there is no pole. How the rows stand — fanRow */
uniform vec2 uGrid;                          /* columns and rows of the mesh, common/scene/radial.js */
uniform float uFanL;                         /* the way over which the shift of that water by the waves fades from node to node, m */
uniform vec3 uFanS;                          /* the rows along the water (fanTh) */
uniform float uFanW;                         /* height of the camera over the water that the width of the near rows is laid for, m: the water at the sides may lie lower than under the camera */
uniform float uFanH, uFanR;                  /* height of the camera over the mean level; far radius of the mesh, m */
uniform vec2 uEyeXZ, uFanF;                  /* point under the camera; direction of the view on the water */
uniform vec4 uFan;                           /* height the rows are laid from, m; angle of the axis of the view below the horizon; the rows at the near and at the far edge */
uniform vec4 uFanG;                          /* edge of the even part: its tangent, its angle, 1 / slope of the tangent there; half of the width at 1 m of depth */
struct FanPlace { vec2 p; float across, along; };   /* point; sides of a cell of the whole mesh taken as one, m: divide by the number of the cells */
float fanC(float a){ return max(cos(a), cos(uFanG.y)); }
/* Half of the width of the row at the distance x along the view: of the frame there. Near the camera the water is uFanW under it, farther — as the mean level */
float fanWide(float x){
  float h = mix(uFanW, uFan.x, x * x / (x * x + uFan.x * uFan.x));
  return uFanG.w * length(vec2(h, x)) * fanC(atan(h, x) - uFan.y);
}
/* The angle of the row y, below the horizon. Two laws between the same edges.
   Along the water: the step grows as the distance to the camera, and beyond about 9 heights of the camera as its square: there a row takes about two pixels of the screen — finer ones would run together.
   At the horizon itself the waves are smoothed and next to nothing moves: the last rows stand 2.5 times farther from each other, and all the others by FAN_THIN closer.
   The sum of such steps is −asinh(FAN_K·tan(θ/2)). uFanS — this sum at the near edge for a camera tilted by 14° (x), at the far one (y), how much farther the near edge is now (z): the more the camera looks down, the
   more rows it needs under itself, and they are taken from the near ones, the far ones hardly move.
   Looking down: even on the screen. The laws change over smoothly with the tilt, the far rows last: rows that run along the crests make them tremble */
const float FAN_K = 18.0, FAN_THIN = 0.09;
float fanS(float th){ return -asinh(FAN_K * tan(0.5 * th)); }
float fanTh(float y){
  float t = mix(uFan.z, uFan.w, y), e = abs(t) - uFanG.x, a = e < 0.0 ? atan(t) : sign(t) * (uFanG.y + e * uFanG.z);
  float r = clamp(y, 0.0, 1.0), q = 1.0 - r, even = smoothstep(0.3 + 0.25 * r * r, 0.8 + 0.3 * r * r, uFan.y);
  float r2 = r * r, r4 = r2 * r2, r16 = r4 * r4 * r4 * r4, s = mix(uFanS.x, uFanS.y, y + FAN_THIN * (r16 * r2 - y)) + uFanS.z * q * q * q;
  return clamp(mix(2.0 * atan(sinh(-s) / FAN_K), uFan.y + a, even), atan(uFan.x, uFanR), 3.12);
}
/* The angle and its change over the whole mesh */
vec2 fanRow(float y){
  const float E = 0.002;
  return vec2(fanTh(y), (fanTh(min(y + E, 1.0)) - fanTh(max(y - E, 0.0))) / (min(y + E, 1.0) - max(y - E, 0.0)));
}
/* The margin around the frame is more columns and rows, laid by the same law (radFootprint). Not beyond the far radius uFanR */
FanPlace fanAt(vec2 q, vec2 r){   /* r — fanRow(q.y) */
  float s = sin(r.x), x = uFan.x * cos(r.x) / s, w = fanWide(x);
  return FanPlace(uEyeXZ + x * uFanF + (2.0 * q.x - 1.0) * w * vec2(-uFanF.y, uFanF.x), 2.0 * w, uFan.x / (s * s) * abs(r.y));
}
/* Back: the row is found by halves, the angle falls evenly from the near edge to the far one */
vec2 fanOf(vec2 xz){
  vec2 d = xz - uEyeXZ;
  float x = dot(d, uFanF), th = atan(uFan.x, x), lo = 0.0, hi = 1.0, y;
  if (th > fanTh(0.0)) y = -0.01;
  else if (th < fanTh(1.0)) y = 1.01;
  else {
    for (int i = 0; i < 7; i++){ y = 0.5 * (lo + hi); if (fanTh(y) > th) lo = y; else hi = y; }
    float a = fanTh(lo), b = fanTh(hi);
    y = mix(lo, hi, clamp((a - th) / max(a - b, 1e-7), 0.0, 1.0));
  }
  return vec2(0.5 + 0.5 * dot(d, vec2(-uFanF.y, uFanF.x)) / fanWide(x), y);
}

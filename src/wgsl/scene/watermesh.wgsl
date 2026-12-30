/* The place of a pixel in the mesh of the water, for what is drawn after the light pass of the mesh (scene/waterplace.frag): the water over the screen (scene/water.wgsl), its foam (scene/waterfoam.wgsl) and the bubbles under it (scene/waterbubbles.wgsl) */
/* The night glow of the plankton is compiled only into a program of its own (js/scene/programs.js): it takes 120 registers in place of 96, also while a uniform switches it off */
const WATER_GLOW: bool = true;
var<private> vLook: vec4f;                   /* metres of the reflected (xy) and of the refracted ray (zw) between which an object may be met, by the waves at the vertices (scene/mirror.frag); from > to — nowhere */
var<private> vHaze: vec3f;                   /* colour of the haze: the sky at the horizon in the direction of the view (water.wgsl) */
var<private> vSee: f32;                    /* counted at the vertices (water.wgsl) */
var<private> vWorld: vec3f;
var<private> vRest: vec2f;
var<private> vLip: vec2f;   /* lip horizontal shift, m (water.wgsl) */
var<private> vFloorY: f32;   /* floor height under the vertex (water.wgsl): initial estimate of the path to the floor */

fn nodeP(a: vec2i, k: i32) -> vec4f { return nodes[5 * (a.y * i32(cam.nodesW) + a.x) + k]; }   /* scene/nodes.wgsl */
var<private> gEx: bool; var<private> gEy: bool; var<private> gX: vec2f; var<private> gY: vec2f;
var<private> g1: vec3f; var<private> g2: vec3f; var<private> gN: vec3f; var<private> g11: f32; var<private> g12: f32; var<private> g22: f32;
/* Shares of the sides of the triangle in a step s along its plane */
fn gShare(s: vec3f) -> vec2f { let h1 = dot(s, g1); let h2 = dot(s, g2); return vec2f(g22 * h1 - g12 * h2, g11 * h2 - g12 * h1) / max(g11 * g22 - g12 * g12, 1e-12); }
/* The way to the next pixel in the same triangle, as the card itself continues it over its edge: d — to the point, dd — how the ray of the neighbour differs */
fn gStep(d: vec3f, dd: vec3f) -> vec2f { let a = dot(gN, d); let b = dot(gN, d + dd); return gShare((d + dd) * (select(10.0, a / b, abs(b) > 0.1 * abs(a) && a * b > 0.0)) - d); }
/* 1 — the cells where the light of lamps may be seen are marked in this frame (scene/lampmark.frag): the program with lamps draws only them; + 2 — those that may show an object are (scene/mirror.frag): the program with the search for
   objects draws them, the one without it all the others. 0 — one program draws all */

var<private> gCell: vec2i;   /* column and row of the cell */
var<private> gMine: bool = true;   /* the pixel belongs to this program */
fn mineAt(g: vec2u) -> bool {   /* scene/waterplace.frag */
  let lamp = mod1(sea.marks, 2.0) > 0.5 && (g.r & 0x4000u) != 0u;
  return g.r >= 0x8000u && lamp == false && (lamp || sea.marks < 1.5 || (g.g >= 0x8000u) == WATER_OBJECTS);
}
/* What the vertices give the pixel in the other variant. false — there is no water here, or another program draws it */
/* px — the pixel, its middle: that of this point, or for the bubbles (scene/waterbubbles.wgsl) one of 4 × 4 */
fn fromMesh(px: vec2f) -> bool {
  let at = vec2i(px);
  let g4 = textureLoad(placeT, at, 0).rg;
  if (sea.marks > 0.5){
    /* A pixel of the other program is counted on up to the last derivative if it stands in one quad of 2 × 2 with a pixel of this one: else the edge of the marks would show. Each pixel looks at itself and across the
       quad, so the two of a row know all four. No more fetches and no waiting for one after another: all the pixels of the screen come here twice */
    let h4 = textureLoad(placeT, at ^ vec2i(1), 0).rg;
    gMine = mineAt(g4);
    let quad = f32(gMine) + f32(mineAt(h4));
    if (quad + abs(dpdx(quad)) < 0.5) { return false; }
  }
  if (g4.r < 0x8000u) { return false; }
  let c0 = vec2i(g4 & vec2u(0xFFFu));
  gCell = c0;
  let tri = i32(g4.r >> 12) & 3;   /* scene/waterplace.frag; the corners of all four go around the same way */
  let ex = vec2i(1, 0); let ey = vec2i(0, 1); var A = c0; var B = c0 + ex; var C = c0 + ey;
  if (tri == 1){ A = c0 + 1; B = c0 + ey; C = c0 + ex; } else if (tri == 2){ A = c0 + ex; B = c0 + 1; C = c0; } else if (tri == 3){ A = c0 + ey; B = c0; C = c0 + 1; }
  let pA = nodeP(A, 0); let pB = nodeP(B, 0); let pC = nodeP(C, 0); let rA = nodeP(A, 1); let rB = nodeP(B, 1); let rC = nodeP(C, 1);
  g1 = pB.xyz - pA.xyz; g2 = pC.xyz - pA.xyz; gN = cross(g1, g2); g11 = dot(g1, g1); g12 = dot(g1, g2); g22 = dot(g2, g2);
  /* the ray of the pixel meets the plane of its triangle */
  let sc = px * sea.pxS - 1.0;
  let o = pA.xyz - cam.eye; let ray = cam.fwd + cam.right * sc.x + cam.up * sc.y;
  let down = dot(gN, ray);
  var f = gShare(ray * (dot(gN, o) / (select(1e-12, down, abs(down) > 1e-12))) - o);
  f = clamp(f, vec2f(0.0), vec2f(1.0)); f /= max(f.x + f.y, 1.0);
  let k = vec3f(1.0 - f.x - f.y, f);
  let P4 = k.x * pA + k.y * pB + k.z * pC; let R4 = k.x * rA + k.y * rB + k.z * rC; let H4 = k.x * nodeP(A, 3) + k.y * nodeP(B, 3) + k.z * nodeP(C, 3);
  vLook = vec4f(1.0, 0.0, 1.0, 0.0);
  if (sea.objOn > 0.5) { vLook = k.x * nodeP(A, 2) + k.y * nodeP(B, 2) + k.z * nodeP(C, 2); }
  if (sea.plkQ.z > 0.5) { gPlk = exp(dot(k, vec3f(nodeP(A, 4).x, nodeP(B, 4).x, nodeP(C, 4).x))); }   /* its clouds, seen through the surface */
  vWorld = P4.xyz; vFloorY = P4.w; vRest = R4.xy; vLip = R4.zw; vHaze = H4.xyz; vSee = H4.w;
  let d = vWorld - cam.eye;
  let z = dot(d, cam.fwd);
  let stX = gStep(d, cam.right * z * sea.pxS.x); let stY = gStep(d, cam.up * z * sea.pxS.y); let r1 = rB.xy - rA.xy; let r2 = rC.xy - rA.xy;
  gX = stX.x * r1 + stX.y * r2; gY = stY.x * r1 + stY.y * r2;
  /* over the edge of a crest the neighbour is another wave: its step does not agree */
  gEx = distance(dpdx(R4.xy), gX) > 0.6 * length(gX); gEy = distance(dpdy(R4.xy), gY) > 0.6 * length(gY);
  return true;
}
/* A number of 0…1 in n bits, for the foam and the bubbles. Rounded by a noise of the pixel, or the haze and the bubbles end in contours, as on a map. 0 and 1 stay as they are */
var<private> dust: f32 = 0.0;
fn bits(v: f32, n: i32) -> u32 { return u32(clamp(v, 0.0, 1.0) * f32((1 << u32(n)) - 1) + dust); }
/* Bicubic sampling of the channels R and G (B-spline over 4 taps): without cells when magnified. size — side of
   the texture level lod */
fn bicubicRG(tex: texture_2d<f32>, uv0: vec2f, size: f32, lod: f32) -> vec2f {
  var uv = uv0;
  uv = uv * size - 0.5;
  let f = fract(uv);
  uv -= f;
  let xc = cubicW(f.x); let yc = cubicW(f.y);
  let c = uv.xxyy + vec2f(-0.5, 1.5).xyxy;
  let s = vec4f(xc.xz + xc.yw, yc.xz + yc.yw);
  let o = (c + vec4f(xc.yw, yc.yw) / s) / size;
  let s0 = textureSampleLevel(tex, wrapS, o.xz, lod).rg; let s1 = textureSampleLevel(tex, wrapS, o.yz, lod).rg;
  let s2 = textureSampleLevel(tex, wrapS, o.xw, lod).rg; let s3 = textureSampleLevel(tex, wrapS, o.yw, lod).rg;
  return mix(mix(s3, s2, s.x), mix(s1, s0, s.x), s.z);   /* s.x + s.y = 1, s.z + s.w = 1: B-spline pair weights */
}

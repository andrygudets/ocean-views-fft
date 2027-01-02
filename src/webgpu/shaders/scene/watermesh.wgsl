/* The place of a pixel in the mesh of the water, for what is drawn after the light pass of the mesh (scene/place.wgsl): the water over the screen (scene/water.wgsl), its foam (scene/waterfoam.wgsl) and the bubbles under it (scene/waterbubbles.wgsl) */
/* The night glow of the plankton stands only in a program of its own: it takes 120 registers in place of 96, also while a uniform switches it off */
override WATER_GLOW: bool = false;
var<private> vLook: vec4f;                   /* metres of the reflected (xy) and of the refracted ray (zw) between which an object may be met, by the waves at the vertices (scene/mirror.frag); from > to — nowhere */
var<private> vHaze: vec3f;                   /* colour of the haze: the sky at the horizon in the direction of the view (water.wgsl) */
var<private> vSee: f32;                    /* counted at the vertices (water.wgsl) */
var<private> vWorld: vec3f;
var<private> vRest: vec2f;
var<private> vLip: vec2f;   /* lip horizontal shift, m (water.wgsl) */
var<private> vFloorY: f32;   /* floor height under the vertex (water.wgsl): initial estimate of the path to the floor */

fn nodeP(a: vec2i, k: i32) -> vec4f { return nodes[4 * (a.y * i32(cam.nodesW) + a.x) + k]; }   /* scene/nodes.wgsl */
var<private> gFoamy: bool;   /* may there be foam, a breaking crest or bubbles in the cells of this triangle (scene/cells.wgsl) */
var<private> gWaked: bool;   /* may a body change the water there */
var<private> gCalm: u32 = 0x3C003C00u;   /* what it leaves of the slope of the ripples of the sea, two halves: 14–62 cm and shorter */
var<private> gOwnLost: f32;   /* variance of its own ripples that the pixel does not show */
var<private> gEx: bool; var<private> gEy: bool; var<private> gX: vec2f; var<private> gY: vec2f;
var<private> gNode: u32;      /* the place in the even mesh of the screen, two halves of 16 bits: it waits through the waves and the ripples, where every register counts */
/* What changes slowly stands at the nodes of that mesh: between the four around the point. Called when it is wanted, after the waves and the ripples: there the shader is the fullest, and these ten numbers would wait through them */
fn lookAt(a: vec2i) -> vec4u { return nodesLook[a.y * i32(cam.nodesW) + a.x]; }
fn nodesHere() {
  let vNode = (2.0 * unpack2x16unorm(gNode) - 0.5) * cam.grid;
  let c0 = clamp(vec2i(floor(vNode)), vec2i(0), vec2i(cam.grid) - 1); let u = clamp(vNode - vec2f(c0), vec2f(0.0), vec2f(1.0));
  let A = c0; let B = c0 + vec2i(1, 0); let C = c0 + vec2i(0, 1); let D = c0 + 1; let w4 = vec4f((1.0 - u.x) * (1.0 - u.y), u.x * (1.0 - u.y), (1.0 - u.x) * u.y, u.x * u.y);
  let a = lookAt(A); let b = lookAt(B); let c = lookAt(C); let d = lookAt(D);
  let one = w4.x * unpack2x16float(a.x) + w4.y * unpack2x16float(b.x) + w4.z * unpack2x16float(c.x) + w4.w * unpack2x16float(d.x); let two = w4.x * unpack2x16float(a.y) + w4.y * unpack2x16float(b.y) + w4.z * unpack2x16float(c.y) + w4.w * unpack2x16float(d.y);
  vHaze = vec3f(one, two.x); vSee = two.y; vFloorY = dot(w4, bitcast<vec4f>(vec4u(a.z, b.z, c.z, d.z)));
  if (sea.plkQ.z > 0.5) { gPlk = exp(dot(w4, bitcast<vec4f>(vec4u(a.w, b.w, c.w, d.w)))); }   /* its clouds, seen through the surface */
  vLook = vec4f(1.0, 0.0, 1.0, 0.0);
  if (sea.objOn > 0.5) { vLook = w4.x * nodeP(A, 2) + w4.y * nodeP(B, 2) + w4.z * nodeP(C, 2) + w4.w * nodeP(D, 2); }
}
/* The place of the point waits through the waves as one number, its depth, m: vWorld is found from it and the ray of the pixel at the end of the waves (wavesRest, scene/watersurface.wgsl). The ray is as long as reaches the depth 1 */
var<private> gDepth: f32;
fn rayAt(px: vec2f) -> vec3f { let sc = px * sea.pxS - 1.0; return cam.fwd + cam.right * sc.x + cam.up * sc.y; }
/* What the vertices give the pixel in the other variant. false — there is no water here */
/* px — the pixel, its middle: that of this point, or for the bubbles (scene/waterbubbles.wgsl) one of 4 × 4 */
fn fromMesh(px: vec2f) -> bool {
  let at = vec2i(px); slowPx = px;
  let g4 = textureLoad(placeT, at, 0).rg;
  if (g4.r < 0x8000u) { return false; }
  gFoamy = (g4.g & 0x4000u) != 0u; gWaked = (g4.g & 0x2000u) != 0u;
  let t = waterReady[triOf(g4)]; let n = px - vec2f(vec2u(t.mid & 0xFFFFu, t.mid >> 16u));
  /* the shares of its corners where the ray of the pixel meets its plane, and at the next pixels. Over the edge of a crest the plane may run away to the horizon: the step is held then */
  let sX = vec3f(t.k[3], t.k[4], t.k[5]); let sY = vec3f(t.k[6], t.k[7], t.k[8]); let k0 = vec3f(t.k[0], t.k[1], t.k[2]) + n.x * sX + n.y * sY; let whole = max(k0.x + k0.y + k0.z, 1e-9);
  var k = max(k0, vec3f(0.0)); let near = max(k.x + k.y + k.z, 1e-9); k /= near;
  gDepth = 1.0 / near;
  let side = vec2f(-t.way.y, t.way.x); vRest = t.at + (k.x + k.y) * t.way + (k.x - k.y) * side; vLip = k.x * unpack2x16float(t.lip[0]) + k.y * unpack2x16float(t.lip[1]) + k.z * unpack2x16float(t.lip[2]);
  gNode = pack2x16unorm(k.x * unpack2x16unorm(t.node[0]) + k.y * unpack2x16unorm(t.node[1]) + k.z * unpack2x16unorm(t.node[2]));
  let kX = k0.xy + sX.xy; let kY = k0.xy + sY.xy; let stX = kX / max(whole + sX.x + sX.y + sX.z, 0.1 * whole) - k0.xy / whole; let stY = kY / max(whole + sY.x + sY.y + sY.z, 0.1 * whole) - k0.xy / whole;
  gX = (stX.x + stX.y) * t.way + (stX.x - stX.y) * side; gY = (stY.x + stY.y) * t.way + (stY.x - stY.y) * side;
  /* over the edge of a crest the neighbour is another wave: its step does not agree */
  gEx = distance(dpdx(vRest), gX) > 0.6 * length(gX); gEy = distance(dpdy(vRest), gY) > 0.6 * length(gY);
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

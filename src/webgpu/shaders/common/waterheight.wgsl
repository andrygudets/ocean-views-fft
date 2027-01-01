/* Bilinear sampling of level 0 with weights in float: 4 texelFetch, tile repeat by mod. The hardware filter
   computes weights in fixed point (~1/256 of a cell), and neighbouring near-plane points are millimetres apart:
   the water height would jump, and the waterline at the lens would go in steps
   (the same in scene/nodes.wgsl, bspline). */
fn bilinF(tex: texture_2d<f32>, uv: vec2f) -> vec4f {
  let n = vec2i(textureDimensions(tex, 0));
  let sz = vec2f(n);
  let x = uv * sz - 0.5;
  let i = floor(x); let f = x - i;
  let a = vec2i(i) & (n - 1); let b = (vec2i(i) + 1) & (n - 1);   /* side is a power of two: repeat by mask */
  let t00 = textureLoad(tex, a, 0); let t10 = textureLoad(tex, vec2i(b.x, a.y), 0);
  let t01 = textureLoad(tex, vec2i(a.x, b.y), 0); let t11 = textureLoad(tex, b, 0);
  return mix(mix(t00, t10, f.x), mix(t01, t11, f.x), f.y);
}

/* Cubic B-spline of level 0 — as the vertices read the waves (nodes.wgsl, bspline) */
fn bsplF(tex: texture_2d<f32>, uv0: vec2f) -> vec4f {
  var uv = uv0;
  let size = vec2f(vec2i(textureDimensions(tex, 0)));
  uv = uv * size - 0.5;
  let f = fract(uv);
  uv -= f;
  let xc = cubicW(f.x); let yc = cubicW(f.y);
  let c = uv.xxyy + vec2f(-0.5, 1.5).xyxy;
  let s = vec4f(xc.xz + xc.yw, yc.xz + yc.yw);
  let o = (c + vec4f(xc.yw, yc.yw) / s) / size.xxyy;
  return mix(mix(bilinF(tex, o.yw), bilinF(tex, o.xw), s.x), mix(bilinF(tex, o.yz), bilinF(tex, o.xz), s.x), s.z);
}
fn dispAt(q: vec2f) -> vec3f { return bsplF(disp1T, q / sea.l1).xyz + bsplF(disp2T, tile2(q)).xyz + bsplF(disp3T, tile3(q)).xyz; }

/* Breaking shift at rest point q — the same as in water.wgsl (common/breakfield.wgsl): a vector
   along the breaking direction. */
fn lipAtQ(q: vec2f, wd: vec2f) -> vec2f {
  return breakDir(jacT, q / sea.l1, wd) * breakLam(jacT, q / sea.l1, breakH(disp1T, disp2T, q, sea.l1), sea.brk, sea.hs);
}

/* Height of the drawn water above world point P (xz), wd — wind direction: rest point q from which
   wave displacement and the breaking shift bring to P — three steps q = P − displacement(q).xz − shift(q) (one step
   is not enough on a steep crest, where displacement changes by metres); height — wave displacement minus the drop
   of the leaning top, as in water.wgsl. Fetches without derivatives only: can be called in a branch. */
fn restUnder(P: vec2f, wd: vec2f) -> vec2f {
  var q = P;
  for (var i = 0; i < 3; i++){
    let d = dispAt(q);
    q = P - d.xz - lipAtQ(q, wd);
  }
  return q;
}
fn waterHeightAt(P: vec2f, wd: vec2f) -> f32 {
  let q = restUnder(P, wd);
  let d = dispAt(q);
  let hB = breakH(disp1T, disp2T, q, sea.l1);
  return d.y - 0.25 * breakLam(jacT, q / sea.l1, hB, sea.brk, sea.hs) * max(hB / (0.5 * sea.hs + 0.3), 0.0);
}

/* The nodes of the water mesh (common/fan.wgsl), counted once per frame right after the camera is known; whoever needs the water of this frame reads them. Five for each node, a row of cam.nodesW after a row:
   0 — place in local coordinates and the height of the floor under it, m; 1 — rest point and the shift of the lip, m; 2 — metres of the reflected and of the refracted ray between which an object may be met, from > to — nowhere;
   3 — colour of the haze before it and what of the floor is seen there; 4 — the logarithm of the density of the plankton; the step to the next node, m. The ripples are not in them: they are finer than the cells */
@group(0) @binding(AUTO) var<storage, read_write> nodesOut: array<vec4f>;

/* Bilinear sample of level 0 with weights in float: 4 texelFetch, tile repeat — by mod (as with REPEAT textures).
   The hardware filter computes weights in fixed point, and the grid moves with the camera: near vertices
   jump between weight steps (for the 1000 m cascade the step is ~15 mm), and from 1 m above the water this shows as jitter. */
fn bilinFetch(tex: texture_2d<f32>, uv: vec2f) -> vec4f {
  let sz = vec2f(sea.texN);
  let m = i32(sea.texN) - 1;   /* N is a power of four (simulate.js): tile repeat — by mask */
  let x = uv * sz - 0.5;
  let i = floor(x); let f = x - i;
  let a = vec2i(i) & vec2i(m); let b = (vec2i(i) + 1) & vec2i(m);
  let t00 = textureLoad(tex, a, 0); let t10 = textureLoad(tex, vec2i(b.x, a.y), 0);
  let t01 = textureLoad(tex, vec2i(a.x, b.y), 0); let t11 = textureLoad(tex, b, 0);
  return mix(mix(t00, t10, f.x), mix(t01, t11, f.x), f.y);
}

/* Cubic B-spline on mip level 0 in 4 bilinear samples (like bicubicR in water.wgsl, but all 4 channels).
   Waves of a few cells pulse in place under bilinear filtering instead of running. The spectrum of the displacement makes up for the
   smoothing of the spline (simulation/fft_first.frag): it goes exactly through the texels. */
fn bspline(tex: texture_2d<f32>, uv0: vec2f) -> vec4f {
  var uv = uv0;
  let size = vec2f(sea.texN);
  uv = uv * size - 0.5;
  let f = fract(uv);
  uv -= f;
  let xc = cubicW(f.x); let yc = cubicW(f.y);
  let c = uv.xxyy + vec2f(-0.5, 1.5).xyxy;
  let s = vec4f(xc.xz + xc.yw, yc.xz + yc.yw);
  let o = (c + vec4f(xc.yw, yc.yw) / s) / size.xxyy;
  let s0 = bilinFetch(tex, o.xz); let s1 = bilinFetch(tex, o.yz);   /* filter weights in float, not hardware */
  let s2 = bilinFetch(tex, o.xw); let s3 = bilinFetch(tex, o.yw);
  return mix(mix(s3, s2, s.x), mix(s1, s0, s.x), s.z);   /* s.x + s.y = 1, s.z + s.w = 1: B-spline pair weights */
}

const FAR_SOFT: f32 = 0.0077;               /* rad */

const FAR_SEEN: f32 = 12000.0;              /* how far the last row looks for crests, m */
const FAR_DROP: f32 = 6.77e-8;              /* the sea falls away with the square of the distance: 1 / (2 · radius of the Earth, 1.16 of it for the refraction in the air), 1/m */
/* A far row is deeper than a wave is long, and the crests between two rows were lost: the horizon came out flat. So the node is lifted to the highest crest inside its row as the camera sees it, by the angle. It stays at its place, and only
   its height changes: the highest of heights that change smoothly changes smoothly too. at — its rest point, deep — the depth of the row along the ray, m */
fn farTop(at: vec2f, deep: f32, soft: f32, last: bool) -> f32 {
  let way = at - cam.eyeXZ;
  let R = length(way); let from_ = max(R - 0.5 * deep, 0.5 * R); let to = select(R + 0.5 * deep, FAR_SEEN, last); var top = -1e9;
  let n = clamp(i32(ceil((to - from_) * 10.0 / sea.farWave.x)), 1, 192);
  let l1 = log2(max(soft / (sea.l1 / 256.0), 1.0)); let l2 = log2(max(soft / (TILE2_M / 256.0), 1.0));
  for (var i = 0; i < n; i++){
    let r = mix(from_, to, (f32(i) + 0.5) / f32(n));
    let p = cam.eyeXZ + way * (r / R);
    top = max(top, (textureSampleLevel(disp1T, wrapS, p / sea.l1, l1).y + textureSampleLevel(disp2T, wrapS, tile2(p), l2).y - cam.eye.y) / r - FAR_DROP * r);
  }
  return cam.eye.y + top * R;
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) q: vec3u) {
  if (any(q.xy > vec2u(cam.grid))) { return; }
  let aPos = vec2f(q.xy) / cam.grid;                       /* place in the mesh: across the frame, from the near edge to the far one */
  let fan = fanAt(aPos, fanRow(aPos.y));
  let node = fanRest(fan, vec2f(fan.across, fan.along) / cam.grid);
  let p0 = node.p;                                                 /* rest point */
  let s = node.step;                                              /* sample step — by the larger side of the cell */
  let lod1 = log2(max(s / (sea.l1 / 256.0), 1.0));
  let lod2 = log2(max(s / (TILE2_M / 256.0), 1.0)); let lod3 = log2(max(s / (TILE3_M / 256.0), 1.0));
  /* The displacement is smoothed far away more than the cells need: every small crest in its full height would stand before the next one and give a sharp edge of its own, 1–2 pixels high. A pixel covers R² / h of its angle
     along the water, R — the way to the camera, h — its height */
  let away = p0 - cam.eyeXZ;
  var sf = max(s, FAR_SOFT * (dot(away, away) + cam.fan.x * cam.fan.x) / cam.fan.x); let keep = sea.farWave.x / 16.0;
  if (sf > keep) { sf = max(mix(sf, keep, sea.farWave.y), s); }   /* the small crests are smoothed, the large waves are not */
  let sm1 = log2(max(sf / (sea.l1 / 256.0), 1.0)); let sm2 = log2(max(sf / (TILE2_M / 256.0), 1.0)); let sm3 = log2(max(sf / (TILE3_M / 256.0), 1.0));
  let uv2 = tile2(p0); let uv3 = tile3(p0);
  var d1 = textureSampleLevel(disp1T, wrapS, p0 / sea.l1, sm1); var d2 = textureSampleLevel(disp2T, wrapS, uv2, sm2); var d3 = textureSampleLevel(disp3T, wrapS, uv3, sm3);
  /* near the camera (level < 1) — through the B-spline, by level 1 we pass smoothly to an ordinary sample */
  if (sm1 < 1.0) { d1 = mix(bspline(disp1T, p0 / sea.l1), d1, smoothstep(0.5, 1.0, sm1)); }
  if (sm2 < 1.0) { d2 = mix(bspline(disp2T, uv2), d2, smoothstep(0.5, 1.0, sm2)); }
  if (sm3 < 1.0) { d3 = mix(bspline(disp3T, uv3), d3, smoothstep(0.5, 1.0, sm3)); }
  let d = d1.xyz + d2.xyz + d3.xyz;

  /* Breaking: the front of a breaking wave leans forward along its own direction n, the top more than the slope
     (common/breakfield.wgsl): smooth fields in world coordinates and the height of the large wave, so neighbouring
     vertices along a crest get close shifts and the shape does not depend on the mesh or the camera. */
  let wd = vec2f(cos(sea.windAng), sin(sea.windAng));
  let nB = breakDir(jacT, p0 / sea.l1, wd);
  let mB = breakAmp(jacT, p0 / sea.l1);
  let qB = max(breakH(disp1T, disp2T, p0, sea.l1) / (0.5 * sea.hs + 0.3), 0.0);   /* height of the large wave */
  let lip = sea.brk * (0.25 * sea.hsW + 0.2) * BRK_GAIN * mB * breakPhi(qB);

  var P = vec3f(p0.x + d.x + nB.x * lip, d.y - 0.25 * lip * qB, p0.y + d.z + nB.y * lip);
  /* row — the depth of the row itself: right under the camera the way along the ray grows without an end to the sides, and by it the near water was taken for the far one and lifted up to the camera */
  let along = dot(away, cam.fanF); let row = select(0.0, fan.along / cam.grid.y, along > 0.0); let deep = select(0.0, row * length(away) / along, row > 0.0); let lift = sea.farWave.y * smoothstep(0.1, 0.3, row / sea.farWave.x) * smoothstep(0.5, 1.0, length(away) / sea.farWave.x);
  if (lift > 0.0) { P.y = mix(P.y, farTop(p0, deep, keep, aPos.y > 1.0 - 0.5 / cam.grid.y), lift); }
  /* The floor height — at the nodes, not in every pixel: in the pixel it is only the initial estimate of the ray path to the floor
     (three steps over the exact height refine it) and the threshold of surf foam, and the floor of every sea lies deeper than 1 m under the water. */
  var ground = 0.0; if (sea.bottom > 0.5) { ground = floorHc(P.xz, 0.0); }
  /* The logarithm of the density of the plankton in the upper metres: its clouds are far larger than a cell */
  var life = 0.0; if (sea.plkQ.z > 0.5) { life = log(plkField(p0, 1.0, 0.25 * s)); }
  let o = 5u * (q.y * u32(cam.nodesW) + q.x);
  nodesOut[o] = vec4f(P, ground); nodesOut[o + 1u] = vec4f(p0, nB * lip); nodesOut[o + 2u] = vec4f(1e4, 0.0, 1e4, 0.0); nodesOut[o + 3u] = vec4f(nodeHaze(P - cam.eye), 0.0); nodesOut[o + 4u] = vec4f(life, s, 0.0, 0.0);
}

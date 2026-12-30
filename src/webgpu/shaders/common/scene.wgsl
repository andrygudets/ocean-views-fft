/* Floor height. Water at rest is at y = 0. The floor is entirely under water: around −sea.floorDepth, no beach and no rocks.
   sea.floorDrop lowers it further when waves are higher than ~20 m, so that troughs do not reach the sand. */

/* The map of heights of the floor (map in src/floors/floor.schema.json, webgl/scene/floortex.js). sea.floorMap: its middle in the world, m; 1 / its sides, 1/m. sea.floorMapH: height of its lowest place over the depth of the
   sea, m; from there to its highest one, m; the limit under the waves, m over that depth as well, above which no ground stands; 1 — there is a map, 0 — none, and all the rest is 0 too */

const FT_PLACES: i32 = 8;                /* as in webgl/scene/floortex.js */

const CORAL_N: i32 = i32(FT_T / 4.0);   /* the heads repeat after the period of the floor tile: the mesh of the floor is built of ready pieces (common/scene/floormesh.js,
                                          which has a copy of this function) */
/* Coral heads (sea.floorLook.w): in a 4 m cell, with probability 0.55 — a head at a random point, radius 0.6–1.8 m,
   height 0.3–1.2 m, smooth dome H·(1 − r²)² (r — distance to the centre in fractions of the radius). Result: x — height, yz — its
   gradient, w — head share (0 — sand between heads, 1 — coral): for the floor colour. */
fn coralHeads(p: vec2f) -> vec4f {
  let x = p / 4.0;
  let i = floor(x); let f = x - i;
  var r = vec4f(0.0);
  for (var yy = -1; yy <= 1; yy++){
    for (var xx = -1; xx <= 1; xx++){
      let c = vec2f(f32(xx), f32(yy));
      let qc = vec2u((vec2i(i) + vec2i(xx, yy)) & vec2i((CORAL_N - 1))) * vec2u(HK1, HK2);   /* shifts of the hash — via addition of constants */
      let rk = hash22Q(qc + vec2u(71u * HK1, 29u * HK2));
      if (rk.y > 0.55) { continue; }
      let R = mix(0.15, 0.45, rk.x);
      let H = mix(0.3, 1.2, hash22Q(qc + vec2u(13u * HK1, 91u * HK2)).x);
      let d = (f - c - hash22Q(qc)) / R;
      let s = 1.0 - dot(d, d);
      if (s <= 0.0) { continue; }
      r.x += H * s * s;
      { let t_ = r.yz + H * 2.0 * s * (-2.0 * d) / (4.0 * R); r.y = t_.x; r.z = t_.y; }
      r.w = max(r.w, smoothstep(0.0, 0.25, s));
    }
  }
  return r;
}
/* Floor — one repeating tile FT_N x FT_N with period FT_T m (webgl/scene/floortex.js, scene/floortex.frag), drawn
   once when the floor is enabled. floorAT: rgb — relief and its slope, layer 0 — of the tile, layers from 1 on — of its maps, one a place, only in a floor that has them; floorBT: sand tone, seagrass field, coral
   colony colour, colony roughness. The tile is read at three scales with a rotation between them:
   ×1 — dunes and patches; ×8 (period 1 km) — large basins; ×1/8 (period 16 m) — small hummocks near the camera.
   Rotation and different scales break the tile repetition. Waves, light, sea depth and coral heads — per pixel.
   textureLod only with level by pixel size: the functions are called in branches and in the vertices. */

const FT_H0: f32 = -1.0; const FT_HR: f32 = 4.0; const FT_SR: f32 = 1.0;   /* tile relief −1…3 m, slope ±1 (floortex.frag) */
const FT_D: f32 = FT_T / FT_N;                       /* tile cell, m */
const FT_HM: f32 = 0.6;                              /* mean tile relief, m */
const FT_K8: f32 = 2.0; const FT_K18: f32 = 0.1;                /* amplitudes of scales ×8 and ×1/8 */
const FT_R8: mat2x2f = mat2x2f(0.7986, 0.6018, -0.6018, 0.7986);    /* 37° rotation for ×8 */
const FT_R18: mat2x2f = mat2x2f(0.6018, -0.7986, 0.7986, 0.6018);   /* −53° rotation for ×1/8 */
fn ftU8(p: vec2f) -> vec2f { return (FT_R8 * p) / (8.0 * FT_T) + vec2f(0.37, 0.61); }
fn ftU18(p: vec2f) -> vec2f { return (FT_R18 * p) * (8.0 / FT_T) + vec2f(0.13, 0.79); }
/* tile mip level for cell d m and floor pixel size fp m (fp = 0 — full detail) */
fn ftLod(fp: f32, d: f32) -> f32 { return log2(max(fp, 1e-4)) - log2(d); }   /* d is a constant: the levels of all scales share one logarithm */
/* tile relief and its slope at tile point u: vec3(height, d/dx, d/dz) */
fn ftRel(u: vec2f, lod: f32) -> vec3f {
  let a = textureSampleLevel(floorAT, wrapS, u, 0, lod);
  return vec3f(FT_H0 + FT_HR * a.r, (a.gb * 2.0 - 1.0) * FT_SR);
}
/* The fine scale fades with pixel size: its hummocks are ~0.7–2.7 m */
fn ftW18(fp: f32) -> f32 { return 1.0 - smoothstep(0.1, 0.3, fp); }
/* Floor relief without sea depth and without coral heads, m, and its slope: vec3(height, d/dx, d/dz).
   Mean relief 2.1 m, as of the former procedural floor. Slope of scale M = s·R — sᵀ·Rᵀ·g (g·R in GLSL). */
fn floorRelief(p: vec2f, fp: f32) -> vec3f {
  var r = ftRel(p / FT_T, ftLod(fp, FT_D));
  let r8 = ftRel(ftU8(p), ftLod(fp, 8.0 * FT_D));
  r.x += FT_K8 * (r8.x - FT_HM) + 1.5;
  { let t_ = r.yz + (FT_K8 / 8.0) * (r8.yz * FT_R8); r.y = t_.x; r.z = t_.y; }
  let w18 = ftW18(fp);
  if (w18 > 0.0){
    let r18 = ftRel(ftU18(p), ftLod(fp, FT_D / 8.0));
    r.x += w18 * FT_K18 * (r18.x - FT_HM);
    { let t_ = r.yz + w18 * FT_K18 * 8.0 * (r18.yz * FT_R18); r.y = t_.x; r.z = t_.y; }
  }
  return r;
}
/* How deep the lowest places of the ground lie, m: with a map — by its low, else at the depth of the sea */
fn floorDeep() -> f32 { return sea.floorDepth + sea.floorDrop - min(sea.floorMapH.x, sea.floorMapH.z); }
/* The ground without the coral heads: the tile and, where the floor has one, its map of heights; m over the depth of the sea (sea.floorDepth + sea.floorDrop), and its slope: vec3(height, d/dx, d/dz). p — in the world */
const FT_SOFT: f32 = 2.0;   /* the ground bends to the limit under the waves so many metres below it */
fn floorGround(p: vec2f, fp: f32) -> vec3f {
  var r = floorRelief(p, fp);
  if (sea.floorMapH.w > 0.5){
    /* On which map the place lies: they do not overlap. On none — beyond the edge of the first one, where the height of its border goes on, the same for all */
    var q = p - sea.floorMap.xy;
    var layer = 1.0;
    for (var i = 1; i < sea.floorPlaces; i++){
      let d = p - sea.floorAt[i].xy;
      if (all((abs(d) * sea.floorMap.zw < vec2f(0.5)))){ q = d; layer = f32(i + 1); }
    }
    /* The texture repeats, the map does not: a cell of the level read is left out at its edges. Beyond them the heights go on, so the slope across an edge is none */
    let u = q * sea.floorMap.zw + 0.5;
    let lod = max(log2(max(fp, 1e-4) * max(sea.floorMap.z, sea.floorMap.w) * FT_N), 0.0); let e = min(exp2(lod) / FT_N, 0.5);
    let a = textureSampleLevel(floorAT, wrapS, clamp(u, vec2f(e), vec2f(1.0 - e)), i32(layer), lod);
    r.x += sea.floorMapH.x + sea.floorMapH.y * a.r;
    { let t_ = r.yz + (a.gb * 1023.0 - 512.0) / 511.0 * vec2f((abs(u - 0.5) < vec2f(0.5))); r.y = t_.x; r.z = t_.y; }
    /* the smooth minimum of the ground and the limit, a polynomial; w is its derivative by the height of the ground */
    let w = clamp(0.5 + 0.5 * (sea.floorMapH.z - r.x) / FT_SOFT, 0.0, 1.0);
    r.x = mix(sea.floorMapH.z, r.x, w) - FT_SOFT * w * (1.0 - w);
    { let t_ = r.yz * (w); r.y = t_.x; r.z = t_.y; }
  }
  return r;
}
fn floorCoral() -> bool { return sea.floorLook.w > 0.0; }
/* p in both functions below — a local point: the floor lies in the world and takes the origin back in.
   Floor height, m: ground + sea depth + coral heads; fp — floor pixel size, m */
fn floorHc(p0: vec2f, fp: f32) -> f32 {
  var p = p0;
  p += sea.org;
  var h = -sea.floorDepth - sea.floorDrop + floorGround(p, fp).x;
  if (floorCoral()) { h += coralHeads(p).x; }
  return h;
}
/* Floor point: height h, slope g, albedo parameters b, coral head share m.
   b: r — sand tone (tile and coarse scale), g — seagrass after threshold (the threshold shifts the coarse scale: seagrass does not
   repeat through the period), b — colony colour, a — colony roughness (fine scale; 0.5 — far away). */
struct FloorPt { h: f32, g: vec2f, b: vec4f, m: f32, }
fn floorAt(p0: vec2f, fp: f32) -> FloorPt {
  var p = p0;
  p += sea.org;
  let r = floorGround(p, fp);
  var f: FloorPt;
  f.h = -sea.floorDepth - sea.floorDrop + r.x;
  f.g = r.yz;
  let b = textureSampleLevel(floorBT, wrapS, p / FT_T, ftLod(fp, FT_D));
  let b8 = textureSampleLevel(floorBT, wrapS, ftU8(p), ftLod(fp, 8.0 * FT_D));
  let gr = b.g + 0.3 * (b8.g - 0.49);   /* seagrass field in fractions of the record: (field + 0.2)/1.3 */
  f.b = vec4f(0.75 * b.r + 0.25 * b8.r, smoothstep(0.38, 0.55, gr), b.b, 0.5);
  f.m = 0.0;
  if (floorCoral()){
    let c = coralHeads(p);
    f.h += c.x; f.g += c.yz; f.m = c.w;
    if (ftW18(fp) > 0.0) { f.b.a = textureSampleLevel(floorBT, wrapS, ftU18(p), ftLod(fp, FT_D / 8.0)).a; }
  }
  return f;
}

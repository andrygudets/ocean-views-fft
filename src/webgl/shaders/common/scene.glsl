uniform float uTime, uWindAng, uStorm, uBottom, uMist;   /* uStorm — cloud cover, uMist — sea spray haze */
uniform vec3  uSun;
uniform vec2  uOrg;   /* origin of the local coordinates in the world, m (common/scene/world.js): for what does not repeat with the tile of the waves */

/* Floor height. Water at rest is at y = 0. The floor is entirely under water: around −uFloorDepth, no beach and no rocks.
   uFloorDrop lowers it further when waves are higher than ~20 m, so that troughs do not reach the sand. */
uniform float uFloorDrop;
uniform float uFloorDepth;   /* floor depth of the selected sea, m */
uniform vec4 uFloorLook;     /* what lies there (look, src/floors/floor.schema.json): strength of the ridges of the relief, strength of the fine sand ripples, seagrass meadows 0…1, coral heads 0 or 1 */
/* The map of heights of the floor (map in src/floors/floor.schema.json, webgl/scene/floortex.js). uFloorMap: its middle in the world, m; 1 / its sides, 1/m. uFloorMapH: height of its lowest place over the depth of the
   sea, m; from there to its highest one, m; the limit under the waves, m over that depth as well, above which no ground stands; 1 — there is a map, 0 — none, and all the rest is 0 too */
uniform vec4 uFloorMap, uFloorMapH;
const int FT_PLACES = 8;                /* as in webgl/scene/floortex.js */
uniform vec2 uFloorAt[FT_PLACES];       /* middles of the maps of the floor in the world, m, all of one size; the first is that of uFloorMap */
uniform int uFloorPlaces;               /* how many there are */
uniform float uFloorHere;    /* how deep the ground lies about the camera, m: without a map the depth of the sea (floorHere, webgl/scene/floortex.js) */
const int CORAL_N = int(FT_T / 4.0);   /* the heads repeat after the period of the floor tile: the mesh of the floor is built of ready pieces (common/scene/floormesh.js,
                                          which has a copy of this function) */
/* Coral heads (uFloorLook.w): in a 4 m cell, with probability 0.55 — a head at a random point, radius 0.6–1.8 m,
   height 0.3–1.2 m, smooth dome H·(1 − r²)² (r — distance to the centre in fractions of the radius). Result: x — height, yz — its
   gradient, w — head share (0 — sand between heads, 1 — coral): for the floor colour. */
vec4 coralHeads(vec2 p){
  vec2 x = p / 4.0;
  vec2 i = floor(x), f = x - i;
  vec4 r = vec4(0.0);
  for (int yy = -1; yy <= 1; yy++){
    for (int xx = -1; xx <= 1; xx++){
      vec2 c = vec2(float(xx), float(yy));
      uvec2 qc = uvec2((ivec2(i) + ivec2(xx, yy)) & (CORAL_N - 1)) * uvec2(HK1, HK2);   /* shifts of the hash — via addition of constants */
      vec2 rk = hash22Q(qc + uvec2(71u * HK1, 29u * HK2));
      if (rk.y > 0.55) continue;
      float R = mix(0.15, 0.45, rk.x);
      float H = mix(0.3, 1.2, hash22Q(qc + uvec2(13u * HK1, 91u * HK2)).x);
      vec2 d = (f - c - hash22Q(qc)) / R;
      float s = 1.0 - dot(d, d);
      if (s <= 0.0) continue;
      r.x += H * s * s;
      r.yz += H * 2.0 * s * (-2.0 * d) / (4.0 * R);
      r.w = max(r.w, smoothstep(0.0, 0.25, s));
    }
  }
  return r;
}
/* Floor — one repeating tile FT_N x FT_N with period FT_T m (webgl/scene/floortex.js, scene/floortex.frag), drawn
   once when the floor is enabled. uFloorA: rgb — relief and its slope, layer 0 — of the tile, layers from 1 on — of its maps, one a place, only in a floor that has them; uFloorB: sand tone, seagrass field, coral
   colony colour, colony roughness. The tile is read at three scales with a rotation between them:
   ×1 — dunes and patches; ×8 (period 1 km) — large basins; ×1/8 (period 16 m) — small hummocks near the camera.
   Rotation and different scales break the tile repetition. Waves, light, sea depth and coral heads — per pixel.
   textureLod only with level by pixel size: the functions are called in branches and in the vertices. */
uniform highp sampler2DArray uFloorA;
uniform highp sampler2D uFloorB;
const float FT_H0 = -1.0, FT_HR = 4.0, FT_SR = 1.0;   /* tile relief −1…3 m, slope ±1 (floortex.frag) */
const float FT_D = FT_T / FT_N;                       /* tile cell, m */
const float FT_HM = 0.6;                              /* mean tile relief, m */
const float FT_K8 = 2.0, FT_K18 = 0.1;                /* amplitudes of scales ×8 and ×1/8 */
const mat2 FT_R8 = mat2(0.7986, 0.6018, -0.6018, 0.7986);    /* 37° rotation for ×8 */
const mat2 FT_R18 = mat2(0.6018, -0.7986, 0.7986, 0.6018);   /* −53° rotation for ×1/8 */
vec2 ftU8(vec2 p){ return (FT_R8 * p) / (8.0 * FT_T) + vec2(0.37, 0.61); }
vec2 ftU18(vec2 p){ return (FT_R18 * p) * (8.0 / FT_T) + vec2(0.13, 0.79); }
/* tile mip level for cell d m and floor pixel size fp m (fp = 0 — full detail) */
float ftLod(float fp, float d){ return log2(max(fp, 1e-4)) - log2(d); }   /* d is a constant: the levels of all scales share one logarithm */
/* tile relief and its slope at tile point u: vec3(height, d/dx, d/dz) */
vec3 ftRel(vec2 u, float lod){
  vec4 a = textureLod(uFloorA, vec3(u, 0.0), lod);
  return vec3(FT_H0 + FT_HR * a.r, (a.gb * 2.0 - 1.0) * FT_SR);
}
/* The fine scale fades with pixel size: its hummocks are ~0.7–2.7 m */
float ftW18(float fp){ return 1.0 - smoothstep(0.1, 0.3, fp); }
/* Floor relief without sea depth and without coral heads, m, and its slope: vec3(height, d/dx, d/dz).
   Mean relief 2.1 m, as of the former procedural floor. Slope of scale M = s·R — sᵀ·Rᵀ·g (g·R in GLSL). */
vec3 floorRelief(vec2 p, float fp){
  vec3 r = ftRel(p / FT_T, ftLod(fp, FT_D));
  vec3 r8 = ftRel(ftU8(p), ftLod(fp, 8.0 * FT_D));
  r.x += FT_K8 * (r8.x - FT_HM) + 1.5;
  r.yz += (FT_K8 / 8.0) * (r8.yz * FT_R8);
  float w18 = ftW18(fp);
  if (w18 > 0.0){
    vec3 r18 = ftRel(ftU18(p), ftLod(fp, FT_D / 8.0));
    r.x += w18 * FT_K18 * (r18.x - FT_HM);
    r.yz += w18 * FT_K18 * 8.0 * (r18.yz * FT_R18);
  }
  return r;
}
/* How deep the lowest places of the ground lie, m: with a map — by its low, else at the depth of the sea */
float floorDeep(){ return uFloorDepth + uFloorDrop - min(uFloorMapH.x, uFloorMapH.z); }
/* The ground without the coral heads: the tile and, where the floor has one, its map of heights; m over the depth of the sea (uFloorDepth + uFloorDrop), and its slope: vec3(height, d/dx, d/dz). p — in the world */
const float FT_SOFT = 2.0;   /* the ground bends to the limit under the waves so many metres below it */
vec3 floorGround(vec2 p, float fp){
  vec3 r = floorRelief(p, fp);
  if (uFloorMapH.w > 0.5){
    /* On which map the place lies: they do not overlap. On none — beyond the edge of the first one, where the height of its border goes on, the same for all */
    vec2 q = p - uFloorMap.xy;
    float layer = 1.0;
    for (int i = 1; i < uFloorPlaces; i++){
      vec2 d = p - uFloorAt[i];
      if (all(lessThan(abs(d) * uFloorMap.zw, vec2(0.5)))){ q = d; layer = float(i + 1); }
    }
    /* The texture repeats, the map does not: a cell of the level read is left out at its edges. Beyond them the heights go on, so the slope across an edge is none */
    vec2 u = q * uFloorMap.zw + 0.5;
    float lod = max(log2(max(fp, 1e-4) * max(uFloorMap.z, uFloorMap.w) * FT_N), 0.0), e = min(exp2(lod) / FT_N, 0.5);
    vec4 a = textureLod(uFloorA, vec3(clamp(u, e, 1.0 - e), layer), lod);
    r.x += uFloorMapH.x + uFloorMapH.y * a.r;
    r.yz += (a.gb * 1023.0 - 512.0) / 511.0 * vec2(lessThan(abs(u - 0.5), vec2(0.5)));
    /* the smooth minimum of the ground and the limit, a polynomial; w is its derivative by the height of the ground */
    float w = clamp(0.5 + 0.5 * (uFloorMapH.z - r.x) / FT_SOFT, 0.0, 1.0);
    r.x = mix(uFloorMapH.z, r.x, w) - FT_SOFT * w * (1.0 - w);
    r.yz *= w;
  }
  return r;
}
bool floorCoral(){ return uFloorLook.w > 0.0; }
/* p in both functions below — a local point: the floor lies in the world and takes the origin back in.
   Floor height, m: ground + sea depth + coral heads; fp — floor pixel size, m */
float floorHc(vec2 p, float fp){
  p += uOrg;
  float h = -uFloorDepth - uFloorDrop + floorGround(p, fp).x;
  if (floorCoral()) h += coralHeads(p).x;
  return h;
}
/* Floor point: height h, slope g, albedo parameters b, coral head share m.
   b: r — sand tone (tile and coarse scale), g — seagrass after threshold (the threshold shifts the coarse scale: seagrass does not
   repeat through the period), b — colony colour, a — colony roughness (fine scale; 0.5 — far away). */
struct FloorPt { float h; vec2 g; vec4 b; float m; };
FloorPt floorAt(vec2 p, float fp){
  p += uOrg;
  vec3 r = floorGround(p, fp);
  FloorPt f;
  f.h = -uFloorDepth - uFloorDrop + r.x;
  f.g = r.yz;
  vec4 b = textureLod(uFloorB, p / FT_T, ftLod(fp, FT_D));
  vec4 b8 = textureLod(uFloorB, ftU8(p), ftLod(fp, 8.0 * FT_D));
  float gr = b.g + 0.3 * (b8.g - 0.49);   /* seagrass field in fractions of the record: (field + 0.2)/1.3 */
  f.b = vec4(0.75 * b.r + 0.25 * b8.r, smoothstep(0.38, 0.55, gr), b.b, 0.5);
  f.m = 0.0;
  if (floorCoral()){
    vec4 c = coralHeads(p);
    f.h += c.x; f.g += c.yz; f.m = c.w;
    if (ftW18(fp) > 0.0) f.b.a = textureLod(uFloorB, ftU18(p), ftLod(fp, FT_D / 8.0)).a;
  }
  return f;
}

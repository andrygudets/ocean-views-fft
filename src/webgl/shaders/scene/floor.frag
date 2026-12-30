uniform vec3 uCam;
in vec3 vWorld;
uniform float uWire;
out vec4 frag;
/* 1 — with the light of the lamps of a host; the chunks common/bend.glsl and common/lamps.glsl then stand right here (webgl/scene/programs.js) */
#define FLOOR_LAMPS 0
/* 1 — for the picture that the water looks into (webgl/scene/ground.js) */
#define FLOOR_PICTURE 0
#if FLOOR_PICTURE
uniform float uCoarse;                       /* so many times coarser than a pixel is what the waves leave of the pattern (throughCoarse, webgl/scene/objects.js) */
uniform float uDeep;                         /* under this height, m, nothing of the piece is noticed through the water (groundPieces, webgl/scene/ground.js): there the pattern is not counted. Not for the light of the lamps */
void main(){
  gPlain = true;
  float fw = uCoarse * length(fwidth(vWorld.xz)), away = smoothstep(150.0, 400.0, length(uCam - vWorld));   /* far away the mean colour, as the water has it beyond the picture */
  gFloorX = dFdx(vWorld.xz); gFloorY = dFdy(vWorld.xz);
  vec3 col = floorColorFar(vWorld, uSun);
#if !FLOOR_LAMPS
  if (vWorld.y < uDeep || away >= 1.0){ frag = vec4(col, 1.0); return; }
#endif
  FloorPt f = floorAt(vWorld.xz, fw);   /* without the finest relief and grains: through the waves they are not seen, and with them the sand is a twelfth darker on the mean */
  col = mix(floorColor(f, vWorld.xz, uSun, uTime, fw, 0.0, true), col, away);
#if FLOOR_LAMPS
  /* the lamps as three.js counts them for the things in the same picture, straight and without the water: lampsReal (common/lamps.glsl) corrects both */
  for (int i = 0; i < uLampN; i++){
    vec3 v = uLampP[i].xyz - vec3(vWorld.x, f.h, vWorld.z);
    float d2 = max(dot(v, v), 1e-4), R = uLampP[i].w;
    if (d2 < R * R) col += gFlAlb * uLampC[i].rgb * (0.31831 * lampWin(sqrt(d2), R) / max(d2, 0.01) * max(dot(gFlN, v) / sqrt(d2), 0.0));
  }
#endif
  frag = vec4(col, 1.0);
}
#else
void main(){
  if (uWire > 0.5){ frag = vec4(toneOf(vec3(0.30, 0.25, 0.15)), 1.0); return; }   /* wire mode: floor lines are dimmed so the water mesh reads above them */
  float dist = length(uCam - vWorld);
  float fw = length(fwidth(vWorld.xz));   /* take derivatives before any branches */
  gFloorX = dFdx(vWorld.xz); gFloorY = dFdy(vWorld.xz);
  vec3 col, dir = normalize(vWorld - uCam);
  bool wet = rayStartsUnder(dir);
  if (wet) underInit(dist);   /* first of all the density of the plankton on the way: it takes part in the losses */
  /* The pattern of the floor gives way to its mean colour only where the water has left 3 to 1 % of it, little by little: at a tenth, all at once, a dark coral head turned into sand at a line. Before that a reduced
     computation, from 5 %. By the way in the water alone: how dark it is at that depth changes nothing in the contrast. Seen from the air the floor is under the water, which draws it itself */
  vec3 cW = waterCt(0.5);
  float lost = min(cW.r, min(cW.g, cW.b)) * dist, even = wet ? max(smoothstep(3.5, 4.6, lost), smoothstep(130.0, 160.0, dist)) : 1.0;
#if FLOOR_LAMPS
  const bool LIT = true;   /* the light of a lamp on the floor is no pattern: at night it is seen where nothing is left of that, so it is counted to the end of the range */
#else
  const bool LIT = false;
#endif
  if (wet){ float coarse = min(exp(0.785 * waterBp(0.5).g * dist), 6.0); fw *= coarse; gFloorX *= coarse; gFloorY *= coarse; }   /* the water blurs the pattern (scene/softwide.frag): so much coarser it is read. The same numbers as in webgl/scene/soften.js */
  if (even >= 1.0 && !LIT) col = floorColorFar(vWorld, uSun);
  else {
    FloorPt f = floorAt(vWorld.xz, fw);   /* vertex height is interpolated: the exact one comes from the floor tile */
    col = floorColor(f, vWorld.xz, uSun, uTime, fw, FLOOR_BLUR_K * dist, dist > 90.0 || lost > 3.0);
    if (even > 0.0) col = mix(col, floorColorFar(vWorld, uSun), even);
#if FLOOR_LAMPS
    col += gFlAlb * lampsMatte(vec3(vWorld.x, f.h, vWorld.z), gFlN, max(-f.h, 1e-3)) * 0.31831;
#endif
  }
  if (wet) col = underFog(col, dir, dist);   /* the ray starts under water: water body instead of the haze */
  else col = airFog(col, uCam, vWorld, dir, dist);
  frag = vec4(tone(col), 1.0);
}
#endif

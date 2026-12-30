uniform vec3 uCam;
in vec3 vWorld;
uniform float uWire;
out vec4 frag;
/* 1 — with the light of the lamps of a host; the chunks common/bend.glsl and common/lamps.glsl then stand right here (js/scene/programs.js) */
#define FLOOR_LAMPS 0
void main(){
  if (uWire > 0.5){ frag = vec4(toneOf(vec3(0.30, 0.25, 0.15)), 1.0); return; }   /* wire mode: floor lines are dimmed so the water mesh reads above them */
  float dist = length(uCam - vWorld);
  float fw = length(fwidth(vWorld.xz));   /* take derivatives before any branches */
  gFloorX = dFdx(vWorld.xz); gFloorY = dFdy(vWorld.xz);
  vec3 col, dir = normalize(vWorld - uCam);
  bool wet = rayStartsUnder(dir);
  if (wet) underInit();   /* first of all the density of the plankton on the way: it takes part in the losses */
  /* The pattern of the floor gives way to its mean colour only where the water has left 3 to 1 % of it, little by little: at a tenth, all at once, a dark coral head turned into sand at a line. Before that a reduced
     computation, from 5 %. By the way in the water alone: how dark it is at that depth changes nothing in the contrast. Seen from the air the floor is under the water, which draws it itself */
  vec3 cW = waterCt(0.5);
  float lost = min(cW.r, min(cW.g, cW.b)) * dist, even = wet ? max(smoothstep(3.5, 4.6, lost), smoothstep(130.0, 160.0, dist)) : 1.0;
#if FLOOR_LAMPS
  const bool LIT = true;   /* the light of a lamp on the floor is no pattern: at night it is seen where nothing is left of that, so it is counted to the end of the range */
#else
  const bool LIT = false;
#endif
  float dark;
  vec4 lie = groundPrint(vWorld.xz + uOrg, fw, dist, dark);
  if (wet){ float coarse = min(exp(0.785 * waterBp(0.5).g * dist), 6.0); fw *= coarse; gFloorX *= coarse; gFloorY *= coarse; }   /* the water blurs the pattern (scene/softwide.frag): so much coarser it is read. The same numbers as in js/scene/soften.js */
  gFoot = smoothstep(0.05, 0.35, dark);
  if (even >= 1.0 && !LIT) col = floorColorFar(vWorld, uSun, lie);
  else {
    FloorPt f = floorAt(vWorld.xz, fw);   /* vertex height is interpolated: the exact one comes from the floor tile */
    col = floorColor(f, vWorld.xz, uSun, uTime, fw, FLOOR_BLUR_K * dist, dist > 90.0 || lost > 3.0, lie);
    if (even > 0.0) col = mix(col, floorColorFar(vWorld, uSun, lie), even);
#if FLOOR_LAMPS
    col += gFlAlb * lampsMatte(vec3(vWorld.x, f.h, vWorld.z), gFlN, max(-f.h, 1e-3)) * 0.31831;
#endif
  }
  col *= 1.0 - dark;
  if (wet) col = underFog(col, dir, dist);   /* the ray starts under water: water body instead of the haze */
  else col = airFog(col, uCam, vWorld, dir, dist);
  frag = vec4(tone(col), 1.0);
}

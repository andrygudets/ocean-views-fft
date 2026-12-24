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
  /* far away under water the floor is already hidden by the water body: reduced computation first, then mean colour only */
  vec3 col, dir = normalize(vWorld - uCam);
  bool wet = rayStartsUnder(dir);
  /* seen from the air the floor is under the water, which draws it itself; in the water less than a tenth of the pattern is left: the mean colour will do */
  vec3 cW = waterCt(0.5);
  bool dim = !wet || min(cW.r, min(cW.g, cW.b)) * dist + min(uKdT.r, min(uKdT.g, uKdT.b)) * max(uCamDepth - dir.y * dist, 0.0) > 2.3;
  if (dist > 160.0 || dim) col = floorColorFar(vWorld, uSun);
  else {
    FloorPt f = floorAt(vWorld.xz, fw);   /* vertex height is interpolated: the exact one comes from the floor tile */
    col = floorColor(f, vWorld.xz, uSun, uTime, fw, FLOOR_BLUR_K * dist, dist > 90.0);
#if FLOOR_LAMPS
    col += gFlAlb * lampsMatte(vec3(vWorld.x, f.h, vWorld.z), gFlN, max(-f.h, 1e-3)) * 0.31831;
#endif
  }
  if (wet){ underInit(); col = underFog(col, dir, dist); }   /* the ray starts under water: water body instead of the haze */
  else col = airFog(col, uCam, vWorld, dir, dist);
  frag = vec4(tone(col), 1.0);
}

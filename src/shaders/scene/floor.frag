uniform vec3 uCam;
in vec3 vWorld;
uniform float uWire;
out vec4 frag;
void main(){
  if (uWire > 0.5){ frag = vec4(toneOf(vec3(0.30, 0.25, 0.15)), 1.0); return; }   /* wire mode: floor lines are dimmed so the water mesh reads above them */
  float dist = length(uCam - vWorld);
  float fw = length(fwidth(vWorld.xz));   /* take derivatives before any branches */
  /* far away under water the floor is already hidden by the water body: reduced computation first, then mean colour only */
  vec3 col;
  if (dist > 160.0) col = floorColorFar(vWorld, uSun);
  else {
    FloorPt f = floorAt(vWorld.xz, fw);   /* vertex height is interpolated: the exact one comes from the floor tile */
    col = floorColor(f, vWorld.xz, uSun, uTime, fw, FLOOR_BLUR_K * dist, dist > 90.0);
  }
  vec3 dir = normalize(vWorld - uCam);
  if (rayStartsUnder(dir)){ underInit(); col = underFog(col, dir, dist); }   /* the ray starts under water: water body instead of the haze */
  else {
    if (uMist > 0.0) col = applyMist(col, uCam.y, vWorld.y, dist, uSun);   /* no haze — not computed */
    /* haze colour — as of water (water.frag): horizon in the view direction, at the nadir — without azimuth and without sun */
    float lhD = length(dir.xz);
    vec2 sAz = normalize(uSun.xz + 1e-4);
    vec3 hazeC = skySun(vec3(-sAz.y, 0.0, sAz.x), uSun);
    if (lhD > 1e-5) hazeC = mix(hazeC, skySun(vec3(dir.x / lhD, 0.0, dir.z / lhD), uSun), smoothstep(0.05, 0.25, lhD));
    col = applyHaze(col, hazeC, dist);
  }
  frag = vec4(tone(col), 1.0);
}

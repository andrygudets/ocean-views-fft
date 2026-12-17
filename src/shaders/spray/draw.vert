layout(location = 0) in vec4 aPos;
layout(location = 1) in vec4 aVel;
uniform mat4 uVP;
uniform vec3 uCam;
uniform float uPx, uSizeK, uMaxPt, uAspect, uVH;   /* uSizeK > 1: тот же поток частиц как облака водяной пыли */
out float vA;
out float vSeed;
out float vPx;     /* размер частицы на экране, пикселей */
out float vAge;    /* возраст 0..1 */
out vec3 vDir;     /* xy: направление полёта на экране в осях gl_PointCoord, z: вытяжка вдоль полёта */
void main(){
  float seed = aVel.w;
  float maxLife = 0.8 + 1.6 * fract(seed * 7.13);
  vSeed = seed;
  vA = 0.0; vPx = 0.0; vAge = 0.0; vDir = vec3(1.0, 0.0, 0.0);
  if (aPos.w >= maxLife){
    gl_PointSize = 0.0;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  float k = aPos.w / maxLife;
  float size = 0.12 + 0.6 * k + 0.15 * fract(seed * 3.7);   /* сгусток капель разлетается в водяную пыль */
  float dist = length(uCam - aPos.xyz);
  float px = uPx * size * uSizeK / dist;
  float ps = clamp(px, 1.0, uMaxPt);
  gl_PointSize = ps;
  vPx = ps;
  vAge = k;
  vA = smoothstep(0.0, 0.08, k) * (1.0 - k) * (1.0 - k) * 0.55;

  /* куда частица летит на экране и на сколько своих радиусов сместится за ~0,03 с */
  vec4 c0 = uVP * vec4(aPos.xyz, 1.0);
  vec4 c1 = uVP * vec4(aPos.xyz + aVel.xyz * 0.03, 1.0);
  vec2 sd = (c1.xy / max(c1.w, 1e-3) - c0.xy / max(c0.w, 1e-3)) * vec2(uAspect, 1.0);
  float sl = length(sd);
  vec2 dir = (sl > 1e-6) ? sd / sl : vec2(1.0, 0.0);
  vDir = vec3(dir.x, -dir.y, clamp(sl * 0.5 * uVH / max(0.5 * ps, 1.0), 0.0, 1.5));
  gl_Position = c0;
}

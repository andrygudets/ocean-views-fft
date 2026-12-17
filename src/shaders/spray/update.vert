layout(location = 0) in vec4 aPos;   /* xyz, возраст      */
layout(location = 1) in vec4 aVel;   /* скорость, зерно   */
uniform sampler2D uDisp1, uDisp2;
uniform sampler2D uSprayTex;            /* поле брызг (0..1), координаты покоя / uL1 */
uniform float uL1, uL2, uDt, uWindSpd, uWindAng, uSpray, uSpawnR, uBreak, uCp;
uniform vec2 uSpawnO;                   /* вершина сектора рождения на воде (x, z) */
uniform float uSpawnDir, uSpawnSpan;    /* направление оси сектора и его угол, рад */
uniform uint uFrame;
out vec4 vPos;
out vec4 vVel;

uvec2 pcg2d(uvec2 v){
  v = v * 1664525u + 1013904223u;
  v.x += v.y * 1664525u; v.y += v.x * 1664525u;
  v ^= v >> 16u;
  v.x += v.y * 1664525u; v.y += v.x * 1664525u;
  v ^= v >> 16u;
  return v;
}
vec4 rnd4(float s){
  uvec2 a = pcg2d(uvec2(floatBitsToUint(s), uFrame));
  uvec2 b = pcg2d(a ^ uvec2(0x9E3779B9u, 0x85EBCA6Bu));
  return vec4(vec2(a), vec2(b)) / 4294967296.0;
}
float surfH(vec2 p){
  return textureLod(uDisp1, p / uL1, 0.0).y + textureLod(uDisp2, p / uL2, 0.0).y;
}
void main(){
  vec4 p = aPos, v = aVel;
  float seed = v.w;
  float maxLife = 0.8 + 1.6 * fract(seed * 7.13);
  vec3 wdir = vec3(cos(uWindAng), 0.0, sin(uWindAng));
  if (p.w < maxLife){
    /* полёт: гравитация + сопротивление воздуха тянет к скорости ветра */
    v.xyz += (vec3(0.0, -9.81, 0.0) + (wdir * uWindSpd - v.xyz) * 0.6) * uDt;
    p.xyz += v.xyz * uDt;
    p.w += uDt;
    if (p.w > 0.2 && p.y < surfH(p.xz) - 0.3) p.w = 1000.0;
  } else {
    /* мёртвая частица: пробуем родиться в случайной точке сектора перед камерой (равномерно по площади),
       если там поле брызг: гребень схлопывается сильнее порога брызг */
    vec4 r = rnd4(seed);
    float th = uSpawnDir + (r.y - 0.5) * uSpawnSpan;
    vec2 q = uSpawnO + uSpawnR * sqrt(r.x) * vec2(cos(th), sin(th));
    vec4 d1 = textureLod(uDisp1, q / uL1, 0.0), d2 = textureLod(uDisp2, q / uL2, 0.0);
    float sF = textureLod(uSprayTex, q / uL1, 0.0).r;
    p.w = 1000.0;
    if (r.z < uSpray * min(2.0 * sF, 1.0)){
      p = vec4(q.x + d1.x + d2.x, d1.y + d2.y + 0.1, q.y + d1.z + d2.z, 0.0);
      vec4 r2 = rnd4(seed + 17.0);
      vec3 side = vec3(-wdir.z, 0.0, wdir.x);
      if (r2.w < uBreak * 0.6){
        /* простыня с козырька: летит со скоростью гребня, вверх слабо — падает по переднему склону */
        v.xyz = wdir * uCp * (0.85 + 0.3 * r2.x) + vec3(0.0, 0.5 + 1.5 * r2.y, 0.0) + side * (r2.z - 0.5) * 1.0;
      } else {
        v.xyz = wdir * uWindSpd * (0.2 + 0.4 * r2.x) + vec3(0.0, 1.5 + 5.0 * r2.y, 0.0) + side * (r2.z - 0.5) * 3.0;
      }
    }
  }
  vPos = p;
  vVel = vec4(v.xyz, seed);
}

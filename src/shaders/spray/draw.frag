uniform float uBright, uAlphaK, uSoft, uDetail;
in float vA;
in float vSeed;
in float vPx;
in float vAge;
in vec3 vDir;
out vec4 frag;

vec2 h22(vec2 p){
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453);
}
/* Слой капель внутри частицы. cells — ячеек на радиус, keep — доля ячеек с каплей.
   x: покрытие каплей, y: блик на капле. */
vec2 drops(vec2 d, float cells, float keep, float seed){
  vec2 g = d * cells + seed;
  vec2 i = floor(g), f = fract(g);
  float best = 8.0;
  vec2 bh = vec2(0.0), br = vec2(0.0);
  for (int y = -1; y <= 1; y++){
    for (int x = -1; x <= 1; x++){
      vec2 o = vec2(float(x), float(y));
      vec2 h = h22(i + o);
      vec2 r = o + 0.15 + 0.7 * h - f;
      float dd = dot(r, r);
      if (dd < best){ best = dd; bh = h; br = r; }
    }
  }
  float rad = 0.10 + 0.22 * bh.x;
  float on = step(bh.y, keep);
  float cov = on * (1.0 - smoothstep(rad * 0.6, rad, sqrt(best)));
  float glint = on * (1.0 - smoothstep(0.0, rad * 0.45, length(br + vec2(0.3, -0.3) * rad)));
  return vec2(cov, glint);
}

void main(){
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r = dot(c, c);
  if (r > 1.0) discard;
  float soft = pow(1.0 - r, uSoft);
  float a = soft, glint = 0.0;

  /* Вблизи частица распадается на отдельные капли: три уровня, каждый включается по размеру на экране.
     Вдали (меньше ~10 пикселей) остаётся мягкое пятно. */
  float wD = uDetail * smoothstep(10.0, 30.0, vPx);
  if (wD > 0.0){
    vec2 d = vec2(dot(c, vDir.xy), dot(c, vec2(-vDir.y, vDir.x)));
    d.x /= 1.0 + vDir.z;                              /* капли вытянуты вдоль полёта */
    float keep = 0.8 - 0.45 * vAge;                   /* со временем капель меньше */
    float sd = fract(vSeed * 0.731) * 50.0;
    vec2 dr = drops(d, 2.5, keep, sd);
    float w2 = smoothstep(50.0, 110.0, vPx);
    if (w2 > 0.0) dr = max(dr, drops(d, 7.0, keep * 0.8, sd + 13.0) * w2);
    float w3 = smoothstep(120.0, 220.0, vPx);
    if (w3 > 0.0) dr = max(dr, drops(d, 18.0, keep * 0.6, sd + 29.0) * w3);
    float cov = dr.x * smoothstep(0.0, 0.4, 1.0 - r);  /* к краю сгустка капли редеют */
    a = mix(soft, cov * 1.8 + 0.10 * soft, wD);
    glint = dr.y * wD;
  }

  vec3 x = vec3(uBright * (1.0 + 1.5 * glint));
  x = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
  frag = vec4(pow(clamp(x, 0.0, 1.0), vec3(1.0 / 2.2)), clamp(a * vA * uAlphaK, 0.0, 1.0));
}

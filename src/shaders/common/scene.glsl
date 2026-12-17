uniform float uTime, uWindAng, uStorm, uBottom, uFog, uMist;   /* облачность, туман, водяная пыль */
uniform vec3  uSun;

float hash21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i), b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p){
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++){ s += a * vnoise(p); p = p * 2.03 + 11.7; a *= 0.5; }
  return s;
}

vec2 hash22(vec2 p){
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453);
}

/* Высота дна. Вода в покое на y = 0. Дно целиком под водой: около -35 м, без пляжа и скал.
   uFloorDrop опускает его ещё ниже, когда волны выше ~20 м, чтобы впадины не доставали до песка. */
uniform float uFloorDrop;
float floorH(vec2 p){
  float basin = 3.0 * vnoise(p * 0.012) + 1.2 * vnoise(p * 0.05);
  float dunes = 0.35 * sin(p.x * 0.45 + vnoise(p * 0.15) * 5.0) * vnoise(p * 0.05)
              + 0.10 * sin(p.x * 1.3 + vnoise(p * 0.4) * 6.0) + 0.06 * vnoise(p * 2.0);
  return -35.0 - uFloorDrop + basin + dunes;
}

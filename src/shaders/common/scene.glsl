uniform float uTime, uWindAng, uStorm, uBottom, uFog, uMist;   /* облачность, туман, водяная пыль */
uniform vec3  uSun;

/* Высота дна. Вода в покое на y = 0. Дно целиком под водой: около −uFloorDepth, без пляжа и скал.
   uFloorDrop опускает его ещё ниже, когда волны выше ~20 м, чтобы впадины не доставали до песка. */
uniform float uFloorDrop;
uniform float uFloorDepth;   /* глубина дна выбранного моря, м */
uniform float uFloorType;    /* 0 — песок с лугами водорослей, 1 — белый карбонатный песок, 2 — кораллы с песком, 3 — тёмный ил */
/* Коралловые головы (тип дна 2): в клетке 4 м с вероятностью 0,55 — голова в случайной точке, радиус 0,6–1,8 м,
   высота 0,3–1,2 м, гладкий купол H·(1 − r²)² (r — до центра в долях радиуса). Итог: x — высота, yz — её
   градиент, w — доля головы (0 — песок между головами, 1 — коралл): для цвета дна. */
vec4 coralHeads(vec2 p){
  vec2 x = p / 4.0;
  vec2 i = floor(x), f = x - i;
  vec4 r = vec4(0.0);
  for (int yy = -1; yy <= 1; yy++){
    for (int xx = -1; xx <= 1; xx++){
      vec2 c = vec2(float(xx), float(yy));
      vec2 rk = hash22(i + c + vec2(71.0, 29.0));
      if (rk.y > 0.55) continue;
      float R = mix(0.15, 0.45, rk.x);
      float H = mix(0.3, 1.2, hash22(i + c + vec2(13.0, 91.0)).x);
      vec2 d = (f - c - hash22(i + c)) / R;
      float s = 1.0 - dot(d, d);
      if (s <= 0.0) continue;
      r.x += H * s * s;
      r.yz += H * 2.0 * s * (-2.0 * d) / (4.0 * R);
      r.w = max(r.w, smoothstep(0.0, 0.25, s));
    }
  }
  return r;
}
/* Сила гряд по типу дна: у ила рельеф гладкий, между кораллами песок тоньше */
float floorDuneK(){ return uFloorType > 2.5 ? 0.25 : (uFloorType > 1.5 ? 0.6 : 1.0); }
float floorH(vec2 p){
  float env = vnoise(p * 0.05);
  float basin = 3.0 * vnoise(p * 0.012) + 1.2 * env;
  /* Гряды изогнуты: одно среднее направление, а изгибает их плавное искривление координат (25 м, пятна ~40 м),
     фаза ещё искажена шумом. Поворот самого направления по дну (угол как функция точки) умножался на мировую
     координату: гряды учащались с удалением от начала координат (в 200–400 м — до 7 раз). Искривление даёт
     длину гряд 0,6–1,5 от средней и направление ±30° одинаково на любом расстоянии (проверено в numpy). */
  vec2 w = p + 2.4 * vec2(vnoise(p * 0.07), vnoise(p * 0.07 + 17.3))
             + 25.0 * vec2(vnoise(p * 0.025 + 3.1), vnoise(p * 0.025 + 9.4));
  const vec2 dir = vec2(0.9004471, 0.4349655);   /* (cos 0,45, sin 0,45) */
  float dunes = 0.32 * sin(dot(w, dir) * 0.45 + 2.0 * vnoise(p * 0.12)) * env
              + 0.12 * sin(dot(w, vec2(-dir.y, dir.x)) * 1.15 + 3.0 * vnoise(p * 0.32)) * (0.5 + 0.5 * env)
              + 0.06 * vnoise(p * 2.0);
  float heads = (uFloorType > 1.5 && uFloorType < 2.5) ? coralHeads(p).x : 0.0;
  return -uFloorDepth - uFloorDrop + basin + dunes * floorDuneK() + heads;
}

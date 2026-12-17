uniform float uTime, uWindAng, uStorm, uBottom, uFog, uMist;   /* облачность, туман, водяная пыль */
uniform vec3  uSun;

/* Высота дна. Вода в покое на y = 0. Дно целиком под водой: около -35 м, без пляжа и скал.
   uFloorDrop опускает его ещё ниже, когда волны выше ~20 м, чтобы впадины не доставали до песка. */
uniform float uFloorDrop;
float floorH(vec2 p){
  float env = vnoise(p * 0.05);
  float basin = 3.0 * vnoise(p * 0.012) + 1.2 * env;
  /* гряды изогнуты: направление медленно поворачивается по дну, фаза искажена шумом */
  vec2 w = p + 2.4 * vec2(vnoise(p * 0.07), vnoise(p * 0.07 + 17.3));
  float ang = 0.45 + 0.9 * (vnoise(p * 0.03 + 5.0) - 0.5);
  vec2 dir = vec2(cos(ang), sin(ang));
  float dunes = 0.32 * sin(dot(w, dir) * 0.45 + 2.0 * vnoise(p * 0.12)) * env
              + 0.12 * sin(dot(w, vec2(-dir.y, dir.x)) * 1.15 + 3.0 * vnoise(p * 0.32)) * (0.5 + 0.5 * env)
              + 0.06 * vnoise(p * 2.0);
  return -35.0 - uFloorDrop + basin + dunes;
}
/* Высота дна и её градиент аналитически: vec3(h, dh/dx, dh/dz) — те же формулы, что floorH,
   производная по цепочке через искажение w, угол ang, синусы и огибающую env. Для нормали дна. */
vec3 floorHD(vec2 p){
  vec3 en = vnoiseD(p * 0.05);
  float env = en.x;
  vec2 genv = 0.05 * en.yz;
  vec3 bn = vnoiseD(p * 0.012);
  float basin = 3.0 * bn.x + 1.2 * env;
  vec2 gbasin = 0.036 * bn.yz + 1.2 * genv;
  vec3 wa = vnoiseD(p * 0.07), wb = vnoiseD(p * 0.07 + 17.3);
  vec2 w = p + 2.4 * vec2(wa.x, wb.x);
  vec2 jwx = vec2(1.0, 0.0) + 0.168 * wa.yz;   /* градиент w.x */
  vec2 jwy = vec2(0.0, 1.0) + 0.168 * wb.yz;   /* градиент w.y */
  vec3 an = vnoiseD(p * 0.03 + 5.0);
  float ang = 0.45 + 0.9 * (an.x - 0.5);
  vec2 gang = 0.027 * an.yz;
  float ca = cos(ang), sa = sin(ang);
  vec3 n1 = vnoiseD(p * 0.12), n2 = vnoiseD(p * 0.32), n3 = vnoiseD(p * 2.0);
  float d1 = w.x * ca + w.y * sa;              /* dot(w, dir) */
  float d2 = -w.x * sa + w.y * ca;             /* dot(w, перпендикуляр к dir) */
  vec2 gd1 = jwx * ca + jwy * sa + d2 * gang;
  vec2 gd2 = -jwx * sa + jwy * ca - d1 * gang;
  float ph1 = d1 * 0.45 + 2.0 * n1.x, ph2 = d2 * 1.15 + 3.0 * n2.x;
  vec2 gph1 = 0.45 * gd1 + 0.24 * n1.yz, gph2 = 1.15 * gd2 + 0.96 * n2.yz;
  float e2 = 0.5 + 0.5 * env;
  float dunes = 0.32 * sin(ph1) * env + 0.12 * sin(ph2) * e2 + 0.06 * n3.x;
  vec2 gdunes = 0.32 * (cos(ph1) * env * gph1 + sin(ph1) * genv)
              + 0.12 * (cos(ph2) * e2 * gph2 + 0.5 * sin(ph2) * genv)
              + 0.12 * n3.yz;
  return vec3(-35.0 - uFloorDrop + basin + dunes, gbasin + gdunes);
}

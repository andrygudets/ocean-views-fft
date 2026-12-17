/* Высота дна. Вода в покое на y = 0. Дно целиком под водой: около -35 м, без пляжа и скал.
   G.a1.z опускает его ещё ниже, когда волны выше ~20 м, чтобы впадины не доставали до песка. */
fn floorH(p: vec2<f32>) -> f32 {
  let env = vnoise(p * 0.05);
  let basin = 3.0 * vnoise(p * 0.012) + 1.2 * env;
  /* гряды изогнуты: направление медленно поворачивается по дну, фаза искажена шумом */
  let w = p + 2.4 * vec2<f32>(vnoise(p * 0.07), vnoise(p * 0.07 + 17.3));
  let ang = 0.45 + 0.9 * (vnoise(p * 0.03 + 5.0) - 0.5);
  let dir = vec2<f32>(cos(ang), sin(ang));
  let dunes = 0.32 * sin(dot(w, dir) * 0.45 + 2.0 * vnoise(p * 0.12)) * env
            + 0.12 * sin(dot(w, vec2<f32>(-dir.y, dir.x)) * 1.15 + 3.0 * vnoise(p * 0.32)) * (0.5 + 0.5 * env)
            + 0.06 * vnoise(p * 2.0);
  return -35.0 - G.a1.z + basin + dunes;
}
/* Высота дна и её градиент аналитически: vec3(h, dh/dx, dh/dz) — те же формулы, что floorH,
   производная по цепочке через искажение w, угол ang, синусы и огибающую env. Для нормали дна. */
fn floorHD(p: vec2<f32>) -> vec3<f32> {
  let en = vnoiseD(p * 0.05);
  let env = en.x;
  let genv = 0.05 * en.yz;
  let bn = vnoiseD(p * 0.012);
  let basin = 3.0 * bn.x + 1.2 * env;
  let gbasin = 0.036 * bn.yz + 1.2 * genv;
  let wa = vnoiseD(p * 0.07);
  let wb = vnoiseD(p * 0.07 + 17.3);
  let w = p + 2.4 * vec2<f32>(wa.x, wb.x);
  let jwx = vec2<f32>(1.0, 0.0) + 0.168 * wa.yz;   /* градиент w.x */
  let jwy = vec2<f32>(0.0, 1.0) + 0.168 * wb.yz;   /* градиент w.y */
  let an = vnoiseD(p * 0.03 + 5.0);
  let ang = 0.45 + 0.9 * (an.x - 0.5);
  let gang = 0.027 * an.yz;
  let ca = cos(ang);
  let sa = sin(ang);
  let n1 = vnoiseD(p * 0.12);
  let n2 = vnoiseD(p * 0.32);
  let n3 = vnoiseD(p * 2.0);
  let d1 = w.x * ca + w.y * sa;              /* dot(w, dir) */
  let d2 = -w.x * sa + w.y * ca;             /* dot(w, перпендикуляр к dir) */
  let gd1 = jwx * ca + jwy * sa + d2 * gang;
  let gd2 = -jwx * sa + jwy * ca - d1 * gang;
  let ph1 = d1 * 0.45 + 2.0 * n1.x;
  let ph2 = d2 * 1.15 + 3.0 * n2.x;
  let gph1 = 0.45 * gd1 + 0.24 * n1.yz;
  let gph2 = 1.15 * gd2 + 0.96 * n2.yz;
  let e2 = 0.5 + 0.5 * env;
  let dunes = 0.32 * sin(ph1) * env + 0.12 * sin(ph2) * e2 + 0.06 * n3.x;
  let gdunes = 0.32 * (cos(ph1) * env * gph1 + sin(ph1) * genv)
             + 0.12 * (cos(ph2) * e2 * gph2 + 0.5 * sin(ph2) * genv)
             + 0.12 * n3.yz;
  return vec3<f32>(-35.0 - G.a1.z + basin + dunes, gbasin + gdunes);
}

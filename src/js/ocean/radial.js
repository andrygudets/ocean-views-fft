/* Сетка воды и дна: радиальная, в координатах камеры.
   Вершина задана двумя углами от камеры: азимутом относительно горизонтального направления взгляда
   и углом под горизонтом. Луч с этими углами встречает средний уровень воды (y = 0), там и стоит вершина:
   кольца вокруг точки под камерой и лучи из неё. Диапазоны углов каждый кадр подгоняются под пирамиду
   видимости с запасом (radFootprint), поэтому сетка покрывает видимое и ничего больше. */

/* Сохраняем привязки, чтобы вернуть их в конце. */
const radPrevVAO = gl.getParameter(gl.VERTEX_ARRAY_BINDING);
const radPrevBuf = gl.getParameter(gl.ARRAY_BUFFER_BINDING);

/* Вершины: (u, v) = (i / RAD_COLS, j / RAD_ROWS) — доли диапазонов азимута и угла под горизонтом. */
const radBuf = gl.createBuffer();
{
  const v = new Float32Array((RAD_COLS + 1) * (RAD_ROWS + 1) * 2);
  for (let j = 0, k = 0; j <= RAD_ROWS; j++)
    for (let i = 0; i <= RAD_COLS; i++){ v[k++] = i / RAD_COLS; v[k++] = j / RAD_ROWS; }
  gl.bindBuffer(gl.ARRAY_BUFFER, radBuf);
  gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
}

/* VAO с атрибутом 0 из буфера вершин и своим индексным буфером.
   VAO привязываем ДО индексного буфера: привязка элементов — состояние VAO. */
function radVAO(indices){
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, radBuf);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  return vao;
}

/* Треугольники ячейки: (a, c, b) и (b, c, d). Линии для режима сетки: у каждой ячейки рёбра a–b, a–c, b–c,
   плюс замыкающие рёбра последнего столбца (b–d) и последней строки (c–d). */
const radTriCount = RAD_COLS * RAD_ROWS * 6;
const radWireCount = (RAD_COLS * RAD_ROWS * 3 + RAD_COLS + RAD_ROWS) * 2;
let radVAOTri, radVAOWire;
{
  const row = RAD_COLS + 1;
  const tri = new Uint32Array(radTriCount), line = new Uint32Array(radWireCount);
  let t = 0, l = 0;
  for (let j = 0; j < RAD_ROWS; j++)
    for (let i = 0; i < RAD_COLS; i++){
      const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
      tri[t++] = a; tri[t++] = c; tri[t++] = b; tri[t++] = b; tri[t++] = c; tri[t++] = d;
      line[l++] = a; line[l++] = b;
      line[l++] = a; line[l++] = c;
      line[l++] = b; line[l++] = c;
      if (i === RAD_COLS - 1){ line[l++] = b; line[l++] = d; }
      if (j === RAD_ROWS - 1){ line[l++] = c; line[l++] = d; }
    }
  radVAOTri = radVAO(tri);
  radVAOWire = radVAO(line);
}

gl.bindVertexArray(radPrevVAO);
gl.bindBuffer(gl.ARRAY_BUFFER, radPrevBuf);

/* Подгонка диапазонов углов под пирамиду видимости, раз в кадр.
   Fw, Rt, Ut — единичные векторы камеры вперёд, вправо, вверх; amp — наибольшее ожидаемое смещение
   поверхности от y = 0. Итог: yaw0 — азимут оси сектора, phi — полуширина по азимуту, psiLo и psiHi —
   углы под горизонтом дальнего и ближнего края, hm — высота, по которой ставятся кольца. */
function radFootprint(eye, Fw, Rt, Ut, fov, asp, amp){
  const th = Math.tan(fov / 2), m = 1.15;   /* запас 15 % */
  const PI = Math.PI;
  const wrap = x => { while (x > PI) x -= 2 * PI; while (x <= -PI) x += 2 * PI; return x; };

  /* азимут горизонтальной части взгляда; при взгляде прямо вверх или вниз — горизонтальной части «верха» */
  const yaw0 = Math.hypot(Fw[0], Fw[2]) >= 1e-3 ? Math.atan2(Fw[2], Fw[0]) : Math.atan2(Ut[2], Ut[0]);

  /* высота для колец: камера может быть низко или под средним уровнем во впадине */
  const hm = Math.max(eye[1], 0.6 * amp);

  /* восемь направлений пирамиды: четыре угла и четыре середины сторон */
  let psiMax = -PI, psiMin = PI, azMax = 0;
  for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]]){
    const kx = sx * th * asp * m, ky = sy * th * m;
    const d = norm([Fw[0] + Rt[0] * kx + Ut[0] * ky, Fw[1] + Rt[1] * kx + Ut[1] * ky, Fw[2] + Rt[2] * kx + Ut[2] * ky]);
    const psi = Math.asin(Math.max(-1, Math.min(1, -d[1])));   /* угол под горизонтом */
    const az = wrap(Math.atan2(d[2], d[0]) - yaw0);
    psiMax = Math.max(psiMax, psi); psiMin = Math.min(psiMin, psi);
    azMax = Math.max(azMax, Math.abs(az));
  }

  /* точка прямо под камерой внутри расширенной пирамиды? (вектор вниз в осях камеры) */
  const kz = -Fw[1], kx = -Rt[1], ky = -Ut[1];
  const nadirIn = kz > 0 && Math.abs(kx / kz) <= th * asp * m && Math.abs(ky / kz) <= th * m;

  /* ближний край */
  let psiHi, phi;
  if (nadirIn){ psiHi = PI / 2; phi = PI; }   /* полный круг */
  else { psiHi = psiMax; phi = Math.max(0.2, Math.min(PI, azMax + 0.08)); }

  /* Волны у ближнего края: гребень высотой amp луч встречает ближе к камере, чем плоскость.
     Если гребень сравним с высотой камеры, луч может встретить его прямо у её ног: ближний край
     доводится до точки под камерой. Диапазон азимута при этом не расширяется: гребень укорачивает
     луч, но не меняет его азимута, и сетка позади камеры не нужна. */
  if (amp >= 0.8 * hm) psiHi = PI / 2;
  else if (psiHi < PI / 2 - 1e-3) psiHi = Math.atan(Math.tan(psiHi) * hm / (hm - amp));

  /* Запас по азимуту на горизонтальный сдвиг вершин волнами. Диапазон азимута взят по лучам к плоскости
     y = 0, а волны сдвигают вершины и вбок, на метр-два. Вдали такой сдвиг — ничтожный угол, но в нижних
     углах кадра вода в нескольких метрах от камеры, и тот же сдвиг втягивает край сетки в кадр.
     Поэтому запас — угол, под которым сдвиг dispH виден с расстояния rNear до ближней видимой воды:
     чем ближе ближний край, тем запас больше. rNear учитывает, что гребень укорачивает луч. */
  if (!nadirIn){
    const psiRaw = psiMax;                    /* наибольший угол под горизонтом до поправки на волны */
    const dispH = 0.2 * amp + 0.2;            /* горизонтальный сдвиг вершины волнами, м */
    let margin = 0;
    if (psiRaw > 0.05){
      const rNear = psiRaw >= PI / 2 - 1e-3 ? 0 : (hm - Math.min(amp, 0.5 * hm)) / Math.tan(psiRaw);
      margin = Math.min(0.5, Math.atan(dispH / Math.max(rNear, 0.3)));
    }
    phi = Math.min(PI, phi + margin);
  }

  /* дальний край: не дальше RAD_RMAX; если горизонт или небо в кадре — до RAD_RMAX */
  const psiFloor = Math.atan(hm / RAD_RMAX);
  const psiLo = psiMin <= psiFloor ? psiFloor
              : Math.max(psiFloor, 0.95 * Math.atan(Math.tan(psiMin) * hm / (hm + amp)));

  /* камера смотрит выше горизонта: остаётся тонкая дальняя полоса */
  if (psiHi < psiLo + 0.02) psiHi = psiLo + 0.02;

  /* Вершина веера — позади камеры на наибольший горизонтальный сдвиг вершин волнами: волны сдвигают
     все ближние вершины в одну сторону, и веер с вершиной прямо под камерой отъехал бы от неё, оставив
     перед камерой непокрытую воду. Диапазоны углов считаются от камеры: для сдвинутой вершины они
     чуть шире нужного, так и задумано. */
  const back = 0.35 * amp + 0.5;   /* м */
  return { yaw0, phi, psiLo, psiHi, hm, back,
           ax: eye[0] - Math.cos(yaw0) * back, az: eye[2] - Math.sin(yaw0) * back };
}

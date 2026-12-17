/* Сетка воды и дна: вложенные квадратные кольца вокруг камеры (geometry clipmap).
   Один буфер вершин на все уровни: целые координаты узла (i, j), каждая от -CLIP_N/2 до +CLIP_N/2.
   Мировое положение узла и размер клетки уровня задаёт вершинный шейдер (uCentre, uCell).
   Два набора индексов: FULL — все клетки (уровень 0), RING — без центральной дыры (уровни 1 и выше).
   Индексы уложены по блокам CLIP_BLOCK × CLIP_BLOCK клеток: рисуются только блоки в поле зрения. */

const CLIP_B = CLIP_N / CLIP_BLOCK;   /* блоков на сторону уровня */

/* Индексы треугольников и линий для клеток, где drawn(i, j) истинно; (i, j) — нижний угол клетки.
   Порядок — блок за блоком: внешний цикл по строкам блоков (j), внутренний по столбцам (i).
   Треугольники клетки: (a, c, b) и (b, c, d), диагональ всегда b–c — на ней держатся стыки уровней.
   Линии: у каждой клетки рёбра a–b, a–c, b–c; правое b–d, если клетки (i+1, j) нет в наборе,
   верхнее c–d, если нет клетки (i, j+1) (внешний край и край дыры), иначе их рисует соседняя клетка.
   Для каждого блока запоминаются начало и длина его отрезка в обоих буферах (в индексах). */
function clipIndices(drawn){
  const h = CLIP_N / 2, row = CLIP_N + 1, nb = CLIP_B * CLIP_B;
  const has = (i, j) => i >= -h && i < h && j >= -h && j < h && drawn(i, j);   /* клетка есть в наборе */
  const tri = [], line = [];
  const triOff = new Int32Array(nb), triCnt = new Int32Array(nb);
  const lineOff = new Int32Array(nb), lineCnt = new Int32Array(nb);
  for (let bj = 0, n = 0; bj < CLIP_B; bj++)
    for (let bi = 0; bi < CLIP_B; bi++, n++){
      triOff[n] = tri.length; lineOff[n] = line.length;
      const i0 = -h + bi * CLIP_BLOCK, j0 = -h + bj * CLIP_BLOCK;
      for (let j = j0; j < j0 + CLIP_BLOCK; j++)
        for (let i = i0; i < i0 + CLIP_BLOCK; i++){
          if (!has(i, j)) continue;
          const a = (j + h) * row + (i + h), b = a + 1, c = a + row, d = c + 1;
          tri.push(a, c, b, b, c, d);
          line.push(a, b, a, c, b, c);
          if (!has(i + 1, j)) line.push(b, d);
          if (!has(i, j + 1)) line.push(c, d);
        }
      triCnt[n] = tri.length - triOff[n]; lineCnt[n] = line.length - lineOff[n];
    }
  return { tri: new Uint32Array(tri), line: new Uint32Array(line), triOff, triCnt, lineOff, lineCnt };
}

/* Сохраняем привязки, чтобы вернуть их в конце. */
const clipPrevVAO = gl.getParameter(gl.VERTEX_ARRAY_BINDING);
const clipPrevBuf = gl.getParameter(gl.ARRAY_BUFFER_BINDING);

const clipBuf = gl.createBuffer();
{
  const h = CLIP_N / 2, v = new Float32Array((CLIP_N + 1) * (CLIP_N + 1) * 2);
  for (let j = -h, k = 0; j <= h; j++)
    for (let i = -h; i <= h; i++){ v[k++] = i; v[k++] = j; }
  gl.bindBuffer(gl.ARRAY_BUFFER, clipBuf);
  gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
}

/* VAO с атрибутом 0 из общего буфера вершин и своим индексным буфером.
   VAO привязываем ДО индексного буфера: привязка элементов — состояние VAO. */
function clipVAO(indices){
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, clipBuf);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  return vao;
}

/* Набор сетки: VAO треугольников и VAO линий (режим сетки), отрезки блоков, число непустых блоков. */
function clipMesh(drawn){
  const ix = clipIndices(drawn);
  let used = 0;
  for (let n = 0; n < ix.triCnt.length; n++) if (ix.triCnt[n] > 0) used++;
  return { vao: clipVAO(ix.tri), wireVAO: clipVAO(ix.line),
           triOff: ix.triOff, triCnt: ix.triCnt, lineOff: ix.lineOff, lineCnt: ix.lineCnt, used };
}

const clipFull = clipMesh(() => true);
const clipRing = (() => {
  const hh = CLIP_N / 4 - 1;   /* дыра на 2 клетки этого уровня меньше области предыдущего: уровни перекрываются */
  return clipMesh((i, j) => !(i >= -hh && i < hh && j >= -hh && j < hh));
})();
const clipBlocksAll = clipFull.used + (CLIP_LEVELS - 1) * clipRing.used;   /* непустых блоков на все уровни */

gl.bindVertexArray(clipPrevVAO);
gl.bindBuffer(gl.ARRAY_BUFFER, clipPrevBuf);

/* Шесть плоскостей пирамиды видимости из матрицы VP (Gribb–Hartmann). VP хранится по столбцам:
   элемент (строка r, столбец c) — VP[c*4 + r]. Плоскость (a, b, c, d): точка внутри, если a·x+b·y+c·z+d >= 0. */
function clipPlanes(VP){
  const pl = new Float32Array(24);
  const row = r => [VP[r], VP[4 + r], VP[8 + r], VP[12 + r]];
  const r3 = row(3);
  for (let k = 0; k < 6; k++){
    const rk = row(k >> 1), sg = (k & 1) ? -1 : 1;   /* левая, правая, нижняя, верхняя, ближняя, дальняя */
    for (let e = 0; e < 4; e++) pl[k * 4 + e] = r3[e] + sg * rk[e];
  }
  return pl;
}

/* Коробка [x0,x1]×[y0,y1]×[z0,z1] вне поля зрения: дальний по нормали угол лежит снаружи хотя бы одной плоскости. */
function clipBoxOut(pl, x0, x1, y0, y1, z0, z1){
  for (let k = 0; k < 24; k += 4){
    const a = pl[k], b = pl[k + 1], c = pl[k + 2];
    if (a * (a >= 0 ? x1 : x0) + b * (b >= 0 ? y1 : y0) + c * (c >= 0 ? z1 : z0) + pl[k + 3] < 0) return true;
  }
  return false;
}

/* Отсечение на кадр: для каждого уровня — клетка, центр, видимые блоки, слитые в отрезки индексов.
   pad0 — запас по смещению вершин (м), к нему добавляется малый запас 0,15 блока; y0, y1 — высоты коробки.
   Отрезки: tri и line — пары (начало в индексах, длина). Соседние видимые блоки, чьи отрезки идут
   в буфере подряд, сливаются в один вызов. Итог: blocks — нарисованных блоков, tris — треугольников. */
function clipCull(pl, eye, pad0, y0, y1){
  const lv = [];
  let blocks = 0, tris = 0;
  for (let l = 0; l < CLIP_LEVELS; l++){
    const cell = CLIP_CELL0 * Math.pow(2, l), snap = 2 * cell;
    const cx = Math.round(eye[0] / snap) * snap, cz = Math.round(eye[2] / snap) * snap;
    const mesh = l === 0 ? clipFull : clipRing;
    const pad = pad0 + 0.15 * CLIP_BLOCK * cell, ext = CLIP_BLOCK * cell;
    const tri = [], line = [];
    for (let bj = 0, n = 0; bj < CLIP_B; bj++)
      for (let bi = 0; bi < CLIP_B; bi++, n++){
        if (mesh.triCnt[n] === 0) continue;
        const x0 = cx + (bi * CLIP_BLOCK - CLIP_N / 2) * cell, z0 = cz + (bj * CLIP_BLOCK - CLIP_N / 2) * cell;
        if (clipBoxOut(pl, x0 - pad, x0 + ext + pad, y0, y1, z0 - pad, z0 + ext + pad)) continue;
        blocks++; tris += mesh.triCnt[n] / 3;
        clipRun(tri, mesh.triOff[n], mesh.triCnt[n]);
        clipRun(line, mesh.lineOff[n], mesh.lineCnt[n]);
      }
    lv.push({ mesh, cell, cx, cz, morph: l < CLIP_LEVELS - 1 ? 1 : 0, tri, line });
  }
  return { lv, blocks, tris };
}

/* Добавить отрезок (off, cnt) к списку пар; если он продолжает последний — удлинить последний. */
function clipRun(runs, off, cnt){
  const k = runs.length;
  if (k > 0 && runs[k - 2] + runs[k - 1] === off) runs[k - 1] += cnt;
  else runs.push(off, cnt);
}

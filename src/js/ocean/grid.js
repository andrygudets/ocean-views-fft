/* Сетка воды и дна. */
/* Радиальная сетка [-1,1]^2: плотная у центра, редкая у горизонта */
const SEGS = 250;
const verts = new Float32Array((SEGS + 1) * (SEGS + 1) * 2);
for (let j = 0, k = 0; j <= SEGS; j++)
  for (let i = 0; i <= SEGS; i++){ verts[k++] = i / SEGS * 2 - 1; verts[k++] = j / SEGS * 2 - 1; }
const idx = new Uint16Array(SEGS * SEGS * 6);
for (let j = 0, k = 0; j < SEGS; j++)
  for (let i = 0; i < SEGS; i++){
    const a = j * (SEGS + 1) + i, b = a + 1, c = a + SEGS + 1, d = c + 1;
    idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d;
  }
const gridVAO = gl.createVertexArray();
gl.bindVertexArray(gridVAO);
const gridBuf = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, gridBuf);
gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
const gridIdx = gl.createBuffer();
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gridIdx);
gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);

/* Линии для режима сетки: те же вершины. На ячейку три ребра (a–b вдоль i, a–c вдоль j, диагональ b–c),
   плюс замыкающие рёбра последней строки (j = SEGS) и последнего столбца (i = SEGS). */
const wireIdx = new Uint16Array((SEGS * SEGS * 3 + 2 * SEGS) * 2);
{
  let k = 0;
  for (let j = 0; j < SEGS; j++)
    for (let i = 0; i < SEGS; i++){
      const a = j * (SEGS + 1) + i, b = a + 1, c = a + SEGS + 1;
      wireIdx[k++] = a; wireIdx[k++] = b;
      wireIdx[k++] = a; wireIdx[k++] = c;
      wireIdx[k++] = b; wireIdx[k++] = c;
    }
  for (let i = 0; i < SEGS; i++){
    const a = SEGS * (SEGS + 1) + i;
    wireIdx[k++] = a; wireIdx[k++] = a + 1;
  }
  for (let j = 0; j < SEGS; j++){
    const a = j * (SEGS + 1) + SEGS;
    wireIdx[k++] = a; wireIdx[k++] = a + SEGS + 1;
  }
}
/* VAO создаём и привязываем ДО привязки индексного буфера: привязка элементов — состояние VAO,
   и gridVAO должен сохранить свои индексы треугольников. */
const gridWireVAO = gl.createVertexArray();
gl.bindVertexArray(gridWireVAO);
gl.bindBuffer(gl.ARRAY_BUFFER, gridBuf);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
const gridWireIdx = gl.createBuffer();
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gridWireIdx);
gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, wireIdx, gl.STATIC_DRAW);
const gridWireCount = wireIdx.length;
gl.bindVertexArray(gridVAO);   /* как и прежде: после сетки привязан gridVAO */

/* Бэкенд GPU поверх WebGL2. Симуляция и сцена задают работу данными: программа, цель, окно, состояние,
   uniform-ы, текстуры, сетка — и не обращаются к WebGL сами. Обращения к gl.* живут только в engine/*
   (здесь, в текстурах, программах и самопроверке форматов probe.js). Перенос на другой движок (three.js,
   Babylon.js) заменяет engine/* своей реализацией тех же функций; остальной код не меняется.
   Цель с несколькими текстурами разных форматов (MRT: последний проход FFT, проход пены) другой бэкенд
   может разбить на несколько проходов, если его цели принимают только один формат на все вложения. */

/* Значения uniform-ов: число — float; массив из 2–4 чисел — vec2–vec4; остальное — через обёртки. */
const GPU = {
  i:  v => ({ t: 1, v }),   /* int */
  ui: v => ({ t: 2, v }),   /* uint */
  fv: v => ({ t: 3, v }),   /* массив float */
  m4: v => ({ t: 4, v }),   /* матрица 4×4 по столбцам */
  uv2: v => ({ t: 5, v }),  /* uvec2 */
  iv2: v => ({ t: 6, v }),  /* ivec2 */
  m2a: v => ({ t: 7, v }),  /* массив mat2 (Float32Array по столбцам) */
  v2a: v => ({ t: 8, v }),  /* массив vec2 */
  iv2a: v => ({ t: 9, v }), /* массив ivec2 (Int32Array) */
};

function gpuUniform(p, name, v){
  const l = p.u(name);
  if (typeof v === 'number') gl.uniform1f(l, v);
  else if (v.t === 1) gl.uniform1i(l, v.v);
  else if (v.t === 2) gl.uniform1ui(l, v.v);
  else if (v.t === 3) gl.uniform1fv(l, v.v);
  else if (v.t === 4) gl.uniformMatrix4fv(l, false, v.v);
  else if (v.t === 5) gl.uniform2ui(l, v.v[0], v.v[1]);
  else if (v.t === 6) gl.uniform2i(l, v.v[0], v.v[1]);
  else if (v.t === 7) gl.uniformMatrix2fv(l, false, v.v);
  else if (v.t === 8) gl.uniform2fv(l, v.v);
  else if (v.t === 9) gl.uniform2iv(l, v.v);
  else if (v.length === 2) gl.uniform2fv(l, v);
  else if (v.length === 3) gl.uniform3fv(l, v);
  else gl.uniform4fv(l, v);
}

/* Состояние прохода. Не заданное берётся по умолчанию: без смешивания, без теста глубины, запись глубины
   включена, окно глубины [0, 1]. blend: 'alpha' — обычная прозрачность, 'premul' — предумноженная альфа.
   depth: тест LEQUAL. */
const GPU_BLEND = { alpha: () => [gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA], premul: () => [gl.ONE, gl.ONE_MINUS_SRC_ALPHA] };
function gpuState(s){
  s = s || {};
  if (s.blend){ gl.enable(gl.BLEND); const f = GPU_BLEND[s.blend](); gl.blendFunc(f[0], f[1]); }
  else gl.disable(gl.BLEND);
  if (s.depth){ gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); }
  else gl.disable(gl.DEPTH_TEST);
  gl.depthMask(s.depthMask !== false);
  const r = s.depthRange || [0, 1];
  gl.depthRange(r[0], r[1]);
}

/* Текстура формата key (GPU_FORMAT_DEFS: 'rgba32f', 'rgba16f', 'rg16f', 'r16f', 'rgba8', 'r8').
   o: filter ('linear' | 'nearest'), mips, size (сторона или [w, h]), clamp (края не заворачиваются). */
function gpuTex(key, o){
  const t = makeTexFmt(key, o.filter === 'nearest' ? gl.NEAREST : gl.LINEAR, !!o.mips, o.size);
  if (o.clamp){
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  return t;
}
/* Цель рендера из текстур одного размера w × h (несколько текстур — несколько выходов фрагментного шейдера). */
function gpuTarget(texs, w, h){ return { fb: makeFB(texs), tex: texs, w, h }; }
function gpuFree(target){
  gl.deleteFramebuffer(target.fb);
  for (const t of target.tex) gl.deleteTexture(t);
}
function gpuMips(tex){ genMips(tex); }

/* Плитка n × n (n — степень двойки) с полной цепочкой mip-уровней: формат 'rgb10a2' или 'rgba8' (оба рендерятся
   и фильтруются в ядре WebGL2), трилинейный фильтр, повтор по краям. Уровень 0 рисуется как цель (gpuTarget),
   остальные — gpuMips после рисования. */
function gpuTexTile(key, n){
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texStorage2D(gl.TEXTURE_2D, Math.round(Math.log2(n)) + 1, key === 'rgb10a2' ? gl.RGB10_A2 : gl.RGBA8, n, n);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  return t;
}

/* Очистка цели (null — кадр) цветом rgba; depth — и глубины тоже. */
function gpuClear(target, rgba, depth){
  gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fb : null);
  gl.disable(gl.SCISSOR_TEST);
  gl.clearColor(rgba[0], rgba[1], rgba[2], rgba[3]);
  if (depth) gl.depthMask(true);
  gl.clear(gl.COLOR_BUFFER_BIT | (depth ? gl.DEPTH_BUFFER_BIT : 0));
}

/* Проход: o.prog — программа; o.target — цель (null — кадр); o.viewport — [x, y, w, h] (по умолчанию вся
   цель); o.state — состояние (gpuState); o.tex — { имя uniform-а: текстура }, блоки текстур по порядку;
   o.uni — { имя: значение }; o.mesh — сетка (иначе полноэкранный прямоугольник), o.wire — режим сетки;
   o.scissor — [x, y, w, h]: рисовать только в этом прямоугольнике цели. */
function gpuPass(o){
  gl.bindFramebuffer(gl.FRAMEBUFFER, o.target ? o.target.fb : null);
  const v = o.viewport || [0, 0, o.target.w, o.target.h];
  gl.viewport(v[0], v[1], v[2], v[3]);
  gpuState(o.state);
  if (o.scissor){ gl.enable(gl.SCISSOR_TEST); gl.scissor(o.scissor[0], o.scissor[1], o.scissor[2], o.scissor[3]); }
  else gl.disable(gl.SCISSOR_TEST);
  gl.useProgram(o.prog);
  let unit = 0;
  if (o.tex) for (const n in o.tex) bindTex(o.prog, n, o.tex[n], unit++);
  if (o.uni) for (const n in o.uni) gpuUniform(o.prog, n, o.uni[n]);
  if (o.mesh) o.mesh.draw(o.wire); else fullscreen();
}

/* Сетка: вершины по comps чисел на вершину в атрибуте 0, треугольники tri и линии line (Uint32Array).
   draw(wire): треугольники; в режиме сетки — сначала только глубина треугольников (дальние линии не
   просвечивают сквозь ближние гребни), затем линии. */
function gpuMesh(verts, comps, tri, line){
  const prevVAO = gl.getParameter(gl.VERTEX_ARRAY_BINDING), prevBuf = gl.getParameter(gl.ARRAY_BUFFER_BINDING);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
  /* VAO привязываем ДО индексного буфера: привязка элементов — состояние VAO */
  const vao = idx => {
    const a = gl.createVertexArray();
    gl.bindVertexArray(a);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, comps, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    return a;
  };
  const vTri = vao(tri), vLine = vao(line), nTri = tri.length, nLine = line.length;
  gl.bindVertexArray(prevVAO);
  gl.bindBuffer(gl.ARRAY_BUFFER, prevBuf);
  return {
    draw(wire){
      gl.bindVertexArray(vTri);
      if (!wire){ gl.drawElements(gl.TRIANGLES, nTri, gl.UNSIGNED_INT, 0); return; }
      gl.colorMask(false, false, false, false);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1, 1);
      gl.drawElements(gl.TRIANGLES, nTri, gl.UNSIGNED_INT, 0);
      gl.colorMask(true, true, true, true);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.bindVertexArray(vLine);
      gl.drawElements(gl.LINES, nLine, gl.UNSIGNED_INT, 0);
    }
  };
}
/* Конец кадра: снять привязку сетки, чтобы следующий кадр начинал с чистого состояния. */
function gpuEndFrame(){ gl.bindVertexArray(null); }

/* Асинхронное чтение float-цели w × h через PBO и fence, без остановки GPU.
   request() — поставить чтение в очередь после уже отправленных команд; poll(out) — true, если прочитано
   (данные в out), false — GPU ещё не дошёл или чтения не было. */
function gpuReadback(target, w, h){
  const pbo = gl.createBuffer();
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo);
  gl.bufferData(gl.PIXEL_PACK_BUFFER, w * h * 16, gl.STREAM_READ);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  let fence = null;
  return {
    pending: () => fence !== null,
    poll(out){
      if (!fence) return false;
      const st = gl.clientWaitSync(fence, 0, 0);
      if (st === gl.TIMEOUT_EXPIRED) return false;
      gl.deleteSync(fence);
      fence = null;
      if (st === gl.WAIT_FAILED) return false;
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, out);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      return true;
    },
    request(){
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fb);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, 0);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
  };
}

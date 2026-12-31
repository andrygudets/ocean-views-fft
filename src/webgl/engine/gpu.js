/* GPU backend over WebGL2. The simulation and the scene describe the work as data: program, target, viewport,
   state, uniforms, textures, mesh — and never touch WebGL themselves. The gl.* calls live only in engine/*
   (here, in textures, programs and the format self-test probe.js). A port to another engine (three.js,
   Babylon.js) replaces engine/* with its own implementation of the same functions; the rest of the code does
   not change. A target with several textures of different formats (MRT: the last FFT pass, the foam pass) can
   be split by another backend into several passes, if its targets accept only one format for all attachments. */

/* Uniform values: a number is a float; an array of 2–4 numbers is vec2–vec4; the rest goes through wrappers. */
const GPU = {
  i:  v => ({ t: 1, v }),   /* int */
  ui: v => ({ t: 2, v }),   /* uint */
  fv: v => ({ t: 3, v }),   /* float array */
  m4: v => ({ t: 4, v }),   /* 4×4 matrix, column-major */
  uv2: v => ({ t: 5, v }),  /* uvec2 */
  iv2: v => ({ t: 6, v }),  /* ivec2 */
  m2a: v => ({ t: 7, v }),  /* mat2 array (Float32Array, column-major) */
  v4a: v => ({ t: 10, v }), /* vec4 array */
  v2a: v => ({ t: 8, v }),  /* vec2 array */
  iv2a: v => ({ t: 9, v }), /* ivec2 array (Int32Array) */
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
  else if (v.t === 10) gl.uniform4fv(l, v.v);
  else if (v.t === 9) gl.uniform2iv(l, v.v);
  else if (v.length === 2) gl.uniform2fv(l, v);
  else if (v.length === 3) gl.uniform3fv(l, v);
  else gl.uniform4fv(l, v);
}

/* Pass state. What is not set takes its default: no blending, no depth test, depth writes
   enabled, depth range [0, 1]. blend: 'alpha' — normal transparency, 'premul' — premultiplied alpha, 'cover' — premultiplied, alpha is what is left
   of the things below, and the target keeps their product, 'most' — the larger of the two, 'times' — their product.
   depth: LEQUAL test. cull — only the triangles that face the camera. */
const GPU_BLEND = { alpha: () => [gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA], premul: () => [gl.ONE, gl.ONE_MINUS_SRC_ALPHA],
  cover: () => [gl.ONE, gl.SRC_ALPHA, gl.ZERO, gl.SRC_ALPHA], most: () => [gl.ONE, gl.ONE, gl.ONE, gl.ONE, gl.MAX], times: () => [gl.ZERO, gl.SRC_COLOR] };
function gpuState(s){
  s = s || {};
  if (s.blend){ gl.enable(gl.BLEND); const f = GPU_BLEND[s.blend](); gl.blendEquation(f[4] || gl.FUNC_ADD); gl.blendFuncSeparate(f[0], f[1], f[2] ?? f[0], f[3] ?? f[1]); }
  else gl.disable(gl.BLEND);
  if (s.depth){ gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); }
  else gl.disable(gl.DEPTH_TEST);
  if (s.cull){ gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CCW); } else gl.disable(gl.CULL_FACE);
  gl.depthMask(s.depthMask !== false);
  const r = s.depthRange || [0, 1];
  gl.depthRange(r[0], r[1]);
}

/* Texture of format key (GPU_FORMAT_DEFS: 'rgba32f', 'rgba16f', 'rg16f', 'r16f', 'rgba8', 'r8').
   o: filter ('linear' | 'nearest'), mips, size (side or [w, h]), clamp (edges are not wrapped). */
function gpuTex(key, o){
  const t = makeTexFmt(key, o.filter === 'nearest' ? gl.NEAREST : gl.LINEAR, !!o.mips, o.size);
  if (o.clamp){
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  return t;
}
/* Render target from textures of the same size w × h (several textures — several fragment shader outputs). In place of a texture may stand one layer of an array, gpuLayer(array, number); .tex then holds the array */
function gpuTarget(texs, w, h){ return { fb: makeFB(texs), tex: texs.map(t => t.array || t), w, h }; }
const gpuLayer = (array, layer) => ({ array, layer });
/* Target with the colour texture tex, or several, and a depth texture (24 bits, read with texelFetch): .depth */
function gpuTargetDepth(tex, w, h){
  const t = gpuTarget([].concat(tex), w, h);
  t.depth = gpuNew('Texture');
  gl.bindTexture(gl.TEXTURE_2D, t.depth);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, w, h);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t.depth, 0);
  const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  if (st !== gl.FRAMEBUFFER_COMPLETE) fail(L('Framebuffer incomplete: 0x', 'Framebuffer неполный: 0x') + st.toString(16));
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return t;
}
/* Target w × h of two whole numbers a pixel, 0…65535 (RG16UI), with a depth texture; read with texelFetch from a usampler2D. A shader writes uvec2 to it, gpuClear takes whole numbers for it */
function gpuTargetWords(w, h){
  const t = gpuNew('Texture');
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RG16UI, w, h);
  for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
  for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
  return Object.assign(gpuTargetDepth(t, w, h), { words: true });
}
/* Target w × h of one whole number a pixel, 32 bits (R32UI); the rest as with gpuTargetWords, but without a depth */
function gpuTargetBits(w, h){
  const t = gpuNew('Texture');
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R32UI, w, h);
  for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
  for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
  return Object.assign(gpuTarget([t], w, h), { words: true });
}
function gpuFree(target){
  gpuDrop('Framebuffer', target.fb);
  if (target.depth) gpuDrop('Texture', target.depth);
  for (const t of target.tex) gpuDrop('Texture', t);
}
function gpuMips(tex){   /* its time goes to the pass that wrote the texture */
  gpuClock.begin(gpuClock.last);
  gpuMipsDraw(tex);
  gpuClock.end();
}
function gpuMipsDraw(tex){
  const info = texInfo.get(tex);
  if (info && !info.mips) return;
  if (!tex.layers){ genMips(tex); return; }
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
}
/* Array of layers n × n, RGB10_A2, repeat at the edges; mips — a full mip chain, and with grazing the anisotropic filter for textureGrad, up to GPU_ANISO.
   In a shader — sampler2DArray. */
const GPU_ANISO = aniso ? Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) : 1;
function gpuTexArray(n, layers, mips, grazing = true){
  const t = gpuNew('Texture'), A = gl.TEXTURE_2D_ARRAY;
  t.layers = layers;   /* tells bindTex and gpuMips the kind of the texture */
  gl.bindTexture(A, t);
  gl.texStorage3D(A, mips ? Math.round(Math.log2(n)) + 1 : 1, gl.RGB10_A2, n, n, layers);
  gl.texParameteri(A, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(A, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(A, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(A, gl.TEXTURE_WRAP_T, gl.REPEAT);
  if (mips && grazing && aniso) gl.texParameterf(A, aniso.TEXTURE_MAX_ANISOTROPY_EXT, GPU_ANISO);
  return t;
}
/* Array of layers n × n of a format as for gpuTex, repeat at the edges, with mips or without, with the same replacements for what the card cannot do (makeTex) */
function gpuTexLayers(key, n, layers, mips = true){
  const t = gpuNew('Texture'), A = gl.TEXTURE_2D_ARRAY, { linear, aniso: grazing } = gpu.formats[key], mip = mips && gpu.formats[key].mip;
  t.layers = layers;
  gl.bindTexture(A, t);
  gl.texStorage3D(A, mip ? Math.round(Math.log2(n)) + 1 : 1, GPU_FORMAT_DEFS[key].ifmt, n, n, layers);
  gl.texParameteri(A, gl.TEXTURE_MIN_FILTER, mip ? (linear ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST_MIPMAP_NEAREST) : linear ? gl.LINEAR : gl.NEAREST);
  gl.texParameteri(A, gl.TEXTURE_MAG_FILTER, linear ? gl.LINEAR : gl.NEAREST);
  gl.texParameteri(A, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(A, gl.TEXTURE_WRAP_T, gl.REPEAT);
  if (mip && aniso && grazing) gl.texParameterf(A, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  texInfo.set(t, { mips: !!mip });
  return t;
}
/* Array of layers n × n of bytes, 'rgba8' or 'rg8', repeat at the edges, linear filter; mips — with a full mip chain, grazing — and with the anisotropic filter */
function gpuTexPlanes(key, n, layers, mips = false, grazing = false){
  const t = gpuNew('Texture'), A = gl.TEXTURE_2D_ARRAY;
  t.layers = layers;
  gl.bindTexture(A, t);
  gl.texStorage3D(A, mips ? Math.round(Math.log2(n)) + 1 : 1, { rgba8: gl.RGBA8, rg8: gl.RG8 }[key], n, n, layers);
  gl.texParameteri(A, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(A, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(A, w, gl.REPEAT);
  if (mips && grazing && aniso) gl.texParameterf(A, aniso.TEXTURE_MAX_ANISOTROPY_EXT, GPU_ANISO);
  return t;
}
/* Target of all layers of an array at once: layer i — fragment shader output i (WebGL2 promises 4) */
function gpuTargetLayers(tex, n, layers){
  const fb = gpuNew('Framebuffer'), at = [];
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  for (let i = 0; i < layers; i++){
    at.push(gl.COLOR_ATTACHMENT0 + i);
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, at[i], tex, 0, i);
  }
  gl.drawBuffers(at);
  const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  if (st !== gl.FRAMEBUFFER_COMPLETE) fail(L('Framebuffer incomplete: 0x', 'Framebuffer неполный: 0x') + st.toString(16));
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { fb, tex: [tex], w: n, h: n };
}

/* Texture of numbers from JavaScript, w × h texels of 4 floats, read with texelFetch; gpuDataSet — new contents, from the row y on */
function gpuData(w, h){ return gpuTex('rgba32f', { filter: 'nearest', size: [w, h], clamp: true }); }
function gpuDataSet(t, w, h, data, y = 0){
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, w, h, gl.RGBA, gl.FLOAT, data);
}
/* Texture of whole numbers from JavaScript, w × h texels of one number, 0…65535 (Uint16Array), read with texelFetch from a usampler2D */
function gpuWords(w, h, data){
  const t = gpuNew('Texture');
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R16UI, w, h);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 2);   /* a row of an odd number of texels is no whole number of 4 bytes */
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RED_INTEGER, gl.UNSIGNED_SHORT, data);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  return t;
}
/* Tile n × n (n is a power of two) with a full mip chain: format 'rgb10a2', 'rgba8' or 'r8' (all are renderable
   and filterable in the WebGL2 core), trilinear filter, repeat at the edges. Level 0 is drawn as a target (gpuTarget),
   the rest — by gpuMips after drawing. */
function gpuTexTile(key, n){
  const t = gpuNew('Texture');
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texStorage2D(gl.TEXTURE_2D, Math.round(Math.log2(n)) + 1, { rgb10a2: gl.RGB10_A2, rgba8: gl.RGBA8, r8: gl.R8 }[key], n, n);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  return t;
}

/* Cube of n × n × n bytes from data, repeat at the edges, linear filter, no mips. In a shader — sampler3D */
function gpuTexCube(n, data){
  const t = gpuNew('Texture'), A = gl.TEXTURE_3D;
  t.deep = n;   /* tells bindTex the kind of the texture */
  gl.bindTexture(A, t);
  gl.texStorage3D(A, 1, gl.R8, n, n, n);
  gl.texSubImage3D(A, 0, 0, 0, 0, n, n, n, gl.RED, gl.UNSIGNED_BYTE, data);
  for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(A, f, gl.LINEAR);
  for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(A, w, gl.REPEAT);
  return t;
}

/* Clear a target (null — the frame) to colour rgba; depth — the depth buffer too; rect — [x, y, w, h], only there. */
function gpuClear(target, rgba, depth, rect){
  gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fb : null);
  if (rect){ gl.enable(gl.SCISSOR_TEST); gl.scissor(...rect); } else gl.disable(gl.SCISSOR_TEST);
  if (target && target.words){
    gl.clearBufferuiv(gl.COLOR, 0, new Uint32Array(rgba));
    if (depth){ gl.depthMask(true); gl.clearBufferfv(gl.DEPTH, 0, [1]); }
    return;
  }
  gl.clearColor(rgba[0], rgba[1], rgba[2], rgba[3]);
  if (depth) gl.depthMask(true);
  gl.clear(gl.COLOR_BUFFER_BIT | (depth ? gl.DEPTH_BUFFER_BIT : 0));
}

/* Pass: o.prog — program; o.target — target (null — the frame); o.viewport — [x, y, w, h] (the whole target
   by default); o.state — state (gpuState); o.tex — { uniform name: texture }, texture units in order;
   o.uni — { name: value }; o.mesh — mesh (fullscreen rectangle otherwise), o.wire — wire mode;
   o.scissor — [x, y, w, h]: draw only inside this target rectangle; o.draws — [{ mesh, uni }]: several meshes in one pass instead of
   o.mesh, each with uniforms of its own. */
function gpuPass(o){
  gpuClock.begin(o.prog.label);
  gpuDraw(o);
  gpuClock.end();
}
function gpuDraw(o){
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
  if (o.draws) for (const d of o.draws){ for (const n in d.uni) gpuUniform(o.prog, n, d.uni[n]); let k = unit; for (const n in d.tex) bindTex(o.prog, n, d.tex[n], k++); if (d.mesh) d.mesh.draw(o.wire); else fullscreen(); }
  else if (o.mesh) o.mesh.draw(o.wire); else fullscreen();
}

/* Mesh: vertices with comps numbers per vertex in attribute 0, triangles tri and lines line (Uint32Array).
   draw(wire): triangles; in wire mode — first the triangles' depth only (far lines do not show through
   near crests), then the lines. free() — not needed any more; freed tells it to a host that keeps a copy of src. */
function gpuMesh(verts, comps, tri, line){
  const prevVAO = gl.getParameter(gl.VERTEX_ARRAY_BINDING), prevBuf = gl.getParameter(gl.ARRAY_BUFFER_BINDING);
  const buf = gpuNew('Buffer'), made = [['Buffer', buf]];
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
  /* Bind the VAO BEFORE the index buffer: the element binding is VAO state */
  const vao = idx => {
    const a = gpuNew('VertexArray');
    gl.bindVertexArray(a);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, comps, gl.FLOAT, false, 0, 0);
    made.push(['VertexArray', a], ['Buffer', gpuNew('Buffer')]);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, made[made.length - 1][1]);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    return a;
  };
  const vTri = vao(tri), vLine = vao(line), nTri = tri.length, nLine = line.length;
  gl.bindVertexArray(prevVAO);
  gl.bindBuffer(gl.ARRAY_BUFFER, prevBuf);
  return {
    src: { verts, comps, tri, line },   /* for a host that draws the mesh itself */
    freed: false,
    free(){ for (const [kind, o] of made) gpuDrop(kind, o); this.freed = true; },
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
/* Triangles that are found anew for every frame, without an index: comps numbers a vertex, most triangles. data — where they are written, set(n) — so many of them stand there now; draw(wire) — as in gpuMesh */
function gpuStream(comps, most){
  const data = new Float32Array(3 * comps * most), a = gpuNew('VertexArray'), b = gpuNew('Buffer');
  let n = 0, lines = null, edges = null;
  const line = () => lines || (lines = Uint32Array.from({ length: 6 * most }, (_, i) => 3 * Math.floor(i / 6) + [0, 1, 1, 2, 2, 0][i % 6]));
  gl.bindVertexArray(a);
  gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, comps, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  return {
    data, get n(){ return n; },
    src: { verts: data, comps, tri: null, get line(){ return line(); }, live: { version: 0, n: 0 } },   /* for a host that draws it itself: live — the version of the data and how many triangles they are */
    set(count){
      n = count; this.src.live.version++; this.src.live.n = n;
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, 3 * comps * n), gl.DYNAMIC_DRAW);
    },
    draw(wire){
      gl.bindVertexArray(a);
      if (!wire){ gl.drawArrays(gl.TRIANGLES, 0, 3 * n); return; }
      if (!edges){ edges = gpuNew('Buffer'); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, edges); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, line(), gl.STATIC_DRAW); }
      gl.colorMask(false, false, false, false);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1, 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3 * n);
      gl.colorMask(true, true, true, true);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.drawElements(gl.LINES, 6 * n, gl.UNSIGNED_INT, 0);
    },
  };
}
/* The list of the copies of all forms of a frame (gpuSolid), 4 numbers a copy, in attribute 5: set(data, n) — the first n of them; points(first, count), quads(first, count) — a point or six vertices (gl_VertexID) for each of so many of them, a mesh for gpuPass */
function gpuCopies(){
  const buffer = gpuNew('Buffer'), a = gpuNew('VertexArray');
  gl.bindVertexArray(a); gl.enableVertexAttribArray(5); gl.vertexAttribDivisor(5, 1); gl.bindVertexArray(null);
  const each = (kind, n) => (first, count) => ({ draw(){ gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 16, 16 * first); gl.drawArraysInstanced(kind, 0, n, count); } });
  return { buffer, points: each(gl.POINTS, 1), quads: each(gl.TRIANGLES, 6), set(data, n){ gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, 4 * n), gl.DYNAMIC_DRAW); } };
}
/* A form that is drawn in many copies. words — its vertices, 9 words of 32 bits each: place, 3 numbers; normal, 4 × 8 bits; colour and roughness, 4 × 16; motion, 4 × 8; skin, 4 × 16 (attributes 0…4); index — of its triangles.
   set(words) — other vertices; copies(list, first, count) — so many copies from the list (gpuCopies) as a mesh for gpuPass; one() — a single copy, whatever the list holds, to build a pipeline; free() */
function gpuSolid(words, index){
  const corners = gpuNew('Buffer'), a = gpuNew('VertexArray'), tri = gpuNew('Buffer'), wide = words.length / 9 > 65535, type = wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, n = index.length;
  let lines = null;
  gl.bindVertexArray(a);
  gl.bindBuffer(gl.ARRAY_BUFFER, corners);
  gl.bufferData(gl.ARRAY_BUFFER, words, gl.STATIC_DRAW);
  [[3, gl.FLOAT, false, 0], [4, gl.BYTE, true, 12], [4, gl.UNSIGNED_SHORT, true, 16], [4, gl.UNSIGNED_BYTE, true, 24], [4, gl.SHORT, true, 28]].forEach(([k, kind, share, at], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, k, kind, share, 36, at); });
  gl.enableVertexAttribArray(5); gl.vertexAttribDivisor(5, 1);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, tri);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, wide ? index : Uint16Array.from(index), gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  /* the edges, for the wire mode: made at its first frame, from what stands on the card */
  function edges(){
    const from = wide ? new Uint32Array(n) : new Uint16Array(n), out = new from.constructor(2 * n);
    gl.getBufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, from);
    for (let i = 0; i < n; i += 3) for (let k = 0; k < 3; k++){ out[2 * (i + k)] = from[i + k]; out[2 * (i + k) + 1] = from[i + (k + 1) % 3]; }
    lines = gpuNew('Buffer');
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, lines);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, out, gl.STATIC_DRAW);
  }
  return {
    n,
    set(words){ gl.bindBuffer(gl.ARRAY_BUFFER, corners); gl.bufferData(gl.ARRAY_BUFFER, words, gl.DYNAMIC_DRAW); },
    copies: (list, first, count) => ({ draw(wire){
      gl.bindVertexArray(a);
      gl.bindBuffer(gl.ARRAY_BUFFER, list.buffer);
      gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 16, 16 * first);
      if (!wire){ gl.drawElementsInstanced(gl.TRIANGLES, n, type, 0, count); return; }
      gl.colorMask(false, false, false, false);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1, 1);
      gl.drawElementsInstanced(gl.TRIANGLES, n, type, 0, count);
      gl.colorMask(true, true, true, true);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      if (lines) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, lines); else edges();
      gl.drawElementsInstanced(gl.LINES, 2 * n, type, 0, count);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, tri);
    } }),
    free(){ for (const b of [corners, tri, lines]) if (b) gpuDrop('Buffer', b); gpuDrop('VertexArray', a); },
  };
}
/* The target of a host that is bound now, as one of ours: its framebuffer and the textures that hang on it */
function gpuTargetBound(w, h){
  const fb = gl.getParameter(gl.FRAMEBUFFER_BINDING), of = at => { const kind = gl.getFramebufferAttachmentParameter(gl.FRAMEBUFFER, at, gl.FRAMEBUFFER_ATTACHMENT_OBJECT_TYPE); return kind === gl.TEXTURE ? gl.getFramebufferAttachmentParameter(gl.FRAMEBUFFER, at, gl.FRAMEBUFFER_ATTACHMENT_OBJECT_NAME) : null; };
  return { fb, w, h, tex: fb ? [of(gl.COLOR_ATTACHMENT0)] : [], depth: fb ? of(gl.DEPTH_ATTACHMENT) : null };
}
/* Points without vertex data: the shader places them by gl_VertexID. of(n) — a mesh of n points for gpuPass */
function gpuPoints(){
  const a = gpuNew('VertexArray');
  return { of: n => ({ src: { points: n }, draw(){ gl.bindVertexArray(a); gl.drawArrays(gl.POINTS, 0, n); } }) };
}
/* End of frame: unbind the mesh so the next frame starts from a clean state. */
function gpuEndFrame(){ gl.bindVertexArray(null); }

/* The same at once: the program waits for the GPU. For rare events only, not for every frame. */
function gpuReadNow(target, w, h, out){
  gl.bindFramebuffer(gl.FRAMEBUFFER, target.fb);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, out);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}
/* A layer n × n of an array RGB10_A2 (gpuTexArray) into out, a Uint32Array: 10 bits each, r the lowest. At once too */
function gpuReadLayer(array, layer, n, out){
  const fb = gpuNew('Framebuffer');
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, array, 0, layer);
  gl.readPixels(0, 0, n, n, gl.RGBA, gl.UNSIGNED_INT_2_10_10_10_REV, out);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gpuDrop('Framebuffer', fb);
}
/* Asynchronous readback of a float target w × h through a buffer and a fence, without stopping the GPU.
   request() — queue the read after the commands already submitted; poll(out) — true if read
   (data in out), false — the GPU has not got there yet or there was no read;
   free() — the readback is not needed any more, nor is a read on its way.
   Every fetch of data stops the page for 0.5–0.8 ms, so the reads of one frame lie side by side in one buffer, a batch, and are fetched at once, by the first who asks when the last of them is done. Reads of two
   frames never share a buffer: the fetch would wait for those that the GPU has not done yet. gpuReadsNext() — a new frame begins: what is asked for from now on goes to another batch */
const READ_ROOM = 65536;   /* bytes of a batch; a larger read gets one of its own size */
const reads = { open: null, spare: [] };
function gpuReadsNext(){ reads.open = null; }
function readBatch(size){
  let b = reads.open;
  if (b && b.used + size <= b.room) return b;
  const i = reads.spare.findIndex(q => q.room >= size);
  if (i >= 0) b = reads.spare.splice(i, 1)[0];
  else {
    const room = Math.max(size, READ_ROOM);
    b = { room, pbo: gpuNew('Buffer'), raw: new Float32Array(room / 4) };
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b.pbo);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, room, gl.STREAM_READ);
  }
  return reads.open = Object.assign(b, { used: 0, left: 0, fence: null, state: '' });   /* left — reads not handed out yet; state — '' on its way, 'read' or 'lost' */
}
/* One read of the batch is handed out or given up; after the last one the batch waits for another frame */
function readDone(b){
  if (--b.left) return;
  if (b.fence){ gpuDrop('Sync', b.fence); b.fence = null; }
  if (reads.open === b) reads.open = null;
  reads.spare.push(b);
}
function gpuReadback(target, w, h){
  const n = w * h * 4;
  let batch = null, at = 0;   /* the batch of the read on its way and its place there, numbers */
  const drop = () => { const b = batch; batch = null; readDone(b); };
  return {
    pending: () => batch !== null,
    poll(out){
      if (!batch) return false;
      const b = batch;
      if (!b.state){
        const st = gl.clientWaitSync(b.fence, 0, 0);
        if (st === gl.TIMEOUT_EXPIRED) return false;
        if (reads.open === b) reads.open = null;   /* what has been fetched takes no more reads */
        b.state = st === gl.WAIT_FAILED ? 'lost' : 'read';
        if (b.state === 'read'){
          gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b.pbo);
          gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, b.raw, 0, b.used / 4);
          gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
        }
      }
      const good = b.state === 'read';
      if (good) out.set(b.raw.subarray(at, at + n));
      drop();
      return good;
    },
    request(){
      if (batch) drop();   /* the read before is not wanted any more */
      batch = readBatch(4 * n);
      at = batch.used / 4;
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fb);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, batch.pbo);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, batch.used);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      batch.used += 4 * n; batch.left++;
      if (batch.fence) gpuDrop('Sync', batch.fence);   /* one fence, after the last read */
      batch.fence = gpuNew('Sync');
    },
    free(){ if (batch) drop(); }
  };
}

/* Time of the passes on the graphics card, for the debug view (webgl/scene/debug.js). Counted only while it is on, and only where the browser gives EXT_disjoint_timer_query_webgl2:
   ms is then { name of the pass: ms per frame }, smoothed; otherwise null. The answers come some frames later. A pass inside a pass counts as the outer one */
const gpuClock = {
  ms: null, last: '', on: false, ext: undefined, depth: 0, frames: [], free: [],
  start(on){   /* a new frame begins */
    if (on && this.ext === undefined) this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.on = on && !!this.ext && this.frames.length < 8;
    if (!on){ this.ms = null; if (!this.frames.length) return; }
    if (this.ext && gl.getParameter(this.ext.GPU_DISJOINT_EXT)) for (const f of this.frames) f.bad = true;
    while (this.frames.length && this.frames[0].every(q => gl.getQueryParameter(q.id, gl.QUERY_RESULT_AVAILABLE))){
      const f = this.frames.shift(), sum = {};
      for (const q of f){ sum[q.name] = (sum[q.name] || 0) + gl.getQueryParameter(q.id, gl.QUERY_RESULT) / 1e6; this.free.push(q.id); }
      if (!on || f.bad || !f.length) continue;
      const was = this.ms;
      this.ms = {};
      for (const n of new Set([...Object.keys(was || {}), ...Object.keys(sum)])){ const v = sum[n] || 0; this.ms[n] = was ? 0.9 * (was[n] || 0) + 0.1 * v : v; }
    }
    if (this.on) this.frames.push([]);
  },
  begin(name){
    this.last = name;
    if (!this.on || !this.frames.length || this.depth++) return;
    const id = this.free.pop() || gpuNew('Query');
    this.frames[this.frames.length - 1].push({ name, id });
    gl.beginQuery(this.ext.TIME_ELAPSED_EXT, id);
  },
  end(){ if (this.on && this.frames.length && !--this.depth) gl.endQuery(this.ext.TIME_ELAPSED_EXT); },
};

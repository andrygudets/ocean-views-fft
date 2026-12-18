/* Самопроверка видеокарты на старте: проверяем не строки расширений, а сами операции, от которых
   зависит демо: полноту FBO и запись/чтение каждого формата, линейную фильтрацию, генерацию
   mip-уровней, анизотропию, целочисленный хэш и точность float. По результату target.js выбирает
   формат и путь фильтрации для пены, брызг и шлейфов. */
const GPU_FORMAT_DEFS = {
  rgba32f: { ifmt: gl.RGBA32F, type: gl.FLOAT,         fmt: gl.RGBA, channels: 4, mips: true },
  rgba16f: { ifmt: gl.RGBA16F, type: gl.HALF_FLOAT,    fmt: gl.RGBA, channels: 4, mips: true },
  rg16f:   { ifmt: gl.RG16F,   type: gl.HALF_FLOAT,    fmt: gl.RG,   channels: 2, mips: false },
  r16f:    { ifmt: gl.R16F,    type: gl.HALF_FLOAT,    fmt: gl.RED,  channels: 1, mips: true },
  rgba8:   { ifmt: gl.RGBA8,   type: gl.UNSIGNED_BYTE, fmt: gl.RGBA, channels: 4, mips: false },
  r8:      { ifmt: gl.R8,      type: gl.UNSIGNED_BYTE, fmt: gl.RED,  channels: 1, mips: false },
};

function hash21JS(x, y){
  const qx = Math.imul(x, 1597334673) >>> 0;
  const qy = Math.imul(y, 3812015801) >>> 0;
  const n = Math.imul((qx ^ qy) >>> 0, 1597334673) >>> 0;
  return (n >>> 8) / 16777216;
}

function probeGPU(){
  const caps = {};
  for (const k in GPU_FORMAT_DEFS) caps[k] = { render: true, linear: true, mip: !!GPU_FORMAT_DEFS[k].mips, aniso: false };
  const res = { formats: caps, floatLinear: false, mathOK: true, precFloat: -1, precInt: -1, summary: '' };

  const pf = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
  const pi = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_INT);
  res.precFloat = pf ? pf.precision : -1;
  res.precInt = pi ? pi.precision : -1;

  function pshader(type, src){
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)){ gl.deleteShader(s); return null; }
    return s;
  }
  function pprogram(fsSrc){
    const vs = pshader(gl.VERTEX_SHADER, FS_VS);
    const fs = pshader(gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs){
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return null;
    }
    const p = gl.createProgram();
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)){ gl.deleteProgram(p); return null; }
    p.loc = {};
    p.u = n => (n in p.loc) ? p.loc[n] : (p.loc[n] = gl.getUniformLocation(p, n));
    return p;
  }
  function clearErrors(){
    for (let i = 0; i < 16; i++) if (gl.getError() === gl.NO_ERROR) return;
  }
  function makeTex(def, w, h){
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, def.ifmt, w, h, 0, def.fmt, def.type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return t;
  }
  function makeFB(tex){
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return fb;
  }

  const writeProg = pprogram(PROBE_WRITE_FS);
  const sampleProg = pprogram(PROBE_SAMPLE_FS);
  const miscProg = pprogram(PROBE_MISC_FS);
  if (!writeProg || !sampleProg){
    res.summary = 'проба недоступна';
    return res;
  }

  /* Цель-приёмник выборок: 1x1 RGBA8, из неё читаем результат в JS. */
  const outTex = makeTex(GPU_FORMAT_DEFS.rgba8, 1, 1);
  const outFB = makeFB(outTex);
  gl.bindFramebuffer(gl.FRAMEBUFFER, outFB);
  const outOK = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  if (!outOK){
    res.summary = 'проба недоступна: RGBA8 неполный';
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.deleteFramebuffer(outFB);
    gl.deleteTexture(outTex);
    gl.deleteProgram(writeProg); gl.deleteProgram(sampleProg);
    if (miscProg) gl.deleteProgram(miscProg);
    return res;
  }

  gl.disable(gl.BLEND);
  gl.disable(gl.DEPTH_TEST);
  gl.colorMask(true, true, true, true);

  function writePattern(fb, def, w, h, mode, color){
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.viewport(0, 0, w, h);
    gl.useProgram(writeProg);
    gl.uniform1i(writeProg.u('uMode'), mode);
    gl.uniform4fv(writeProg.u('uColor'), color || [0, 0, 0, 1]);
    gl.uniform2f(writeProg.u('uSize'), w, h);
    fullscreen();
  }
  function sample(tex, uv, lod, grad, dx, dy){
    gl.bindFramebuffer(gl.FRAMEBUFFER, outFB);
    gl.viewport(0, 0, 1, 1);
    gl.useProgram(sampleProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(sampleProg.u('uTex'), 0);
    gl.uniform2f(sampleProg.u('uUV'), uv[0], uv[1]);
    gl.uniform1f(sampleProg.u('uLod'), lod || 0);
    gl.uniform1i(sampleProg.u('uGrad'), grad ? 1 : 0);
    if (grad) gl.uniform2f(sampleProg.u('uDx'), dx[0], dx[1]);
    if (grad) gl.uniform2f(sampleProg.u('uDy'), dy[0], dy[1]);
    fullscreen();
    const px = new Uint8Array(4);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return [px[0] / 255, px[1] / 255, px[2] / 255, px[3] / 255];
  }
  function expectFor(def, v){
    return [
      v, def.channels > 1 ? v : 0,
      def.channels > 3 ? v : 0,
      def.channels > 3 ? v : 1,
    ];
  }
  function near(got, exp, tol){
    for (let i = 0; i < 4; i++) if (!(Math.abs(got[i] - exp[i]) <= tol)) return false;
    return true;
  }

  for (const key in GPU_FORMAT_DEFS){
    const def = GPU_FORMAT_DEFS[key];
    const cap = caps[key];
    clearErrors();

    /* 1. Полнота FBO, запись сплошного цвета с разными каналами и чтение обратно. */
    const tex = makeTex(def, 4, 4);
    const fb = makeFB(tex);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE){
      cap.render = false; cap.linear = false; cap.mip = false; cap.aniso = false;
      gl.deleteFramebuffer(fb); gl.deleteTexture(tex);
      clearErrors();
      continue;
    }
    writePattern(fb, def, 4, 4, 0, [0.25, 0.5, 0.75, 1.0]);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const got = sample(tex, [0.125, 0.125], 0, false);
    cap.render = near(got, [0.25, def.channels > 1 ? 0.5 : 0, def.channels > 3 ? 0.75 : 0, 1], 0.05)
              && gl.getError() === gl.NO_ERROR;
    if (!cap.render){
      cap.linear = false; cap.mip = false; cap.aniso = false;
      gl.deleteFramebuffer(fb); gl.deleteTexture(tex);
      clearErrors();
      continue;
    }

    /* 2. Линейная фильтрация: левая половина 0, правая 1, выборка ровно на границе — должно быть 0.5. */
    writePattern(fb, def, 4, 4, 1, null);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const lin = sample(tex, [0.5, 0.5], 0, false);
    cap.linear = near(lin, expectFor(def, 0.5), 0.12) && gl.getError() === gl.NO_ERROR;

    /* 3. Mip-уровни: 8x8 из половин 0 и 1, верхний уровень (lod 3) должен быть 0.5. */
    if (def.mips){
      const mtex = makeTex(def, 8, 8);
      const mfb = makeFB(mtex);
      writePattern(mfb, def, 8, 8, 1, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, mtex);
      gl.generateMipmap(gl.TEXTURE_2D);
      const errMip = gl.getError();
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      const mp = sample(mtex, [0.5, 0.5], 3.0, false);
      cap.mip = errMip === gl.NO_ERROR && gl.getError() === gl.NO_ERROR && cap.linear &&
                near(mp, expectFor(def, 0.5), 0.12);

      /* 4. Анизотропия: полосатая текстура под сильным наклоном; результат с aniso=8 не должен
         отличаться от среднего и от aniso=1 (на части драйверов даёт цветной мусор и полосы). */
      if (cap.mip && aniso){
        const atex = makeTex(def, 32, 32);
        const afb = makeFB(atex);
        writePattern(afb, def, 32, 32, 2, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.bindTexture(gl.TEXTURE_2D, atex);
        gl.generateMipmap(gl.TEXTURE_2D);
        const errA = gl.getError();
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 1);
        const a1 = sample(atex, [0.5, 0.5], 0, true, [16.0 / 32.0, 0.0], [0.0, 1.0 / 32.0]);
        gl.bindTexture(gl.TEXTURE_2D, atex);
        gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
        const a8 = sample(atex, [0.5, 0.5], 0, true, [16.0 / 32.0, 0.0], [0.0, 1.0 / 32.0]);
        const expA = expectFor(def, 0.5);
        cap.aniso = errA === gl.NO_ERROR && gl.getError() === gl.NO_ERROR
                 && near(a1, expA, 0.25) && near(a8, expA, 0.25);
        gl.deleteFramebuffer(afb);
        gl.deleteTexture(atex);
      }
      gl.deleteFramebuffer(mfb);
      gl.deleteTexture(mtex);
    }
    gl.deleteFramebuffer(fb);
    gl.deleteTexture(tex);
    clearErrors();
  }

  /* Хэш и арифметика: целочисленный хэш должен совпасть с JS, exp/sqrt — с ожидаемыми числами. */
  if (miscProg){
    gl.bindFramebuffer(gl.FRAMEBUFFER, outFB);
    gl.viewport(0, 0, 1, 1);
    gl.useProgram(miscProg);
    gl.uniform1i(miscProg.u('uMode'), 0);
    fullscreen();
    let px = new Uint8Array(4);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const hashOK = Math.abs(px[0] / 255 - hash21JS(1, 2)) <= 0.02
                && Math.abs(px[1] / 255 - hash21JS(17, -5)) <= 0.02;
    gl.uniform1i(miscProg.u('uMode'), 1);
    fullscreen();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const arithOK = Math.abs(px[0] / 255 - Math.exp(-0.125)) <= 0.02
                 && Math.abs(px[1] / 255 - 1 / 3) <= 0.02
                 && Math.abs(px[2] / 255 - Math.SQRT1_2) <= 0.02;
    res.mathOK = hashOK && arithOK && gl.getError() === gl.NO_ERROR;
    gl.deleteProgram(miscProg);
  } else {
    res.mathOK = false;
  }
  gl.deleteProgram(writeProg);
  gl.deleteProgram(sampleProg);
  gl.deleteFramebuffer(outFB);
  gl.deleteTexture(outTex);

  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, Math.max(1, canvas.width), Math.max(1, canvas.height));
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, null);
  gl.useProgram(null);
  gl.bindVertexArray(null);

  res.floatLinear = !!floatLinear && caps.rgba32f.render && caps.rgba32f.linear && caps.rgba32f.mip;
  const f = c => (c.render ? 1 : 0) + '' + (c.linear ? 1 : 0) + '' + (c.mip ? 1 : 0) + '' + (c.aniso ? 1 : 0);
  res.summary = 'проба: 32F=' + f(caps.rgba32f) + ' 16F=' + f(caps.rgba16f) +
                ' RG16F=' + f(caps.rg16f) + ' R16F=' + f(caps.r16f) +
                ' RGBA8=' + f(caps.rgba8) + ' R8=' + f(caps.r8) +
                ' (r/l/m/a); 32Fлин=' + (res.floatLinear ? 1 : 0) +
                '; мат=' + (res.mathOK ? 'ok' : 'сбой') +
                ' (' + res.precFloat + '/' + res.precInt + ')';
  return res;
}

const gpu = probeGPU();

/* Выбор первого формата из списка, который прошёл проверку: с mip-уровнями и линейной
   фильтрацией, затем только с линейной, затем хоть сколько-нибудь рендерящийся. */
function pickFmt(keys, needMip, needLinear){
  for (const k of keys){
    const c = gpu.formats[k];
    if (c.render && (!needMip || c.mip) && (!needLinear || c.linear)) return k;
  }
  for (const k of keys){
    const c = gpu.formats[k];
    if (c.render && (!needLinear || c.linear)) return k;
  }
  for (const k of keys) if (gpu.formats[k].render) return k;
  return keys[0];
}

/* GPU self-test at startup: we check not extension strings but the operations the demo depends on:
   FBO completeness and write/read of each format, linear filtering, generation and sampling of
   mip levels (including after MRT and through implicit texture() with REPEAT), the integer hash and
   float precision. From the result target.js picks the format and the filter path for foam, spray and plumes. */
const GPU_FORMAT_DEFS = {
  rgba32f: { ifmt: gl.RGBA32F, type: gl.FLOAT,         fmt: gl.RGBA, channels: 4, mips: true },
  rgba16f: { ifmt: gl.RGBA16F, type: gl.HALF_FLOAT,    fmt: gl.RGBA, channels: 4, mips: true },
  rg16f:   { ifmt: gl.RG16F,   type: gl.HALF_FLOAT,    fmt: gl.RG,   channels: 2, mips: true },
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
  const mrtProg = pprogram(PROBE_MRT_FS);
  const mipProg = pprogram(PROBE_MIP_FS);
  if (!writeProg || !sampleProg || !mrtProg || !mipProg){
    res.summary = 'проба недоступна';
    return res;
  }

  /* Target for single 1x1 samples and implicit mip-level 8x8 sampling: both RGBA8, read into JS. */
  const outTex = makeTex(GPU_FORMAT_DEFS.rgba8, 1, 1);
  const outFB = makeFB(outTex);
  gl.bindFramebuffer(gl.FRAMEBUFFER, outFB);
  const outOK = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  const out8Tex = makeTex(GPU_FORMAT_DEFS.rgba8, 8, 8);
  const out8FB = makeFB(out8Tex);
  gl.bindFramebuffer(gl.FRAMEBUFFER, out8FB);
  const out8OK = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  if (!outOK || !out8OK){
    res.summary = 'проба недоступна: RGBA8 неполный';
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.deleteFramebuffer(outFB); gl.deleteTexture(outTex);
    gl.deleteFramebuffer(out8FB); gl.deleteTexture(out8Tex);
    gl.deleteProgram(writeProg); gl.deleteProgram(sampleProg); gl.deleteProgram(mipProg);
    gl.deleteProgram(mrtProg); if (miscProg) gl.deleteProgram(miscProg);
    return res;
  }

  gl.disable(gl.BLEND);
  gl.disable(gl.DEPTH_TEST);
  gl.colorMask(true, true, true, true);
  gl.activeTexture(gl.TEXTURE0);

  function writePattern(fb, w, h, mode, color){
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.viewport(0, 0, w, h);
    gl.useProgram(writeProg);
    gl.uniform1i(writeProg.u('uMode'), mode);
    gl.uniform4fv(writeProg.u('uColor'), color || [0, 0, 0, 1]);
    gl.uniform2f(writeProg.u('uSize'), w, h);
    fullscreen();
  }
  function renderRamp(fb, w, h){ writePattern(fb, w, h, 3, null); }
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
  function mipDraw(tex, mode, center, span, lod){
    gl.bindFramebuffer(gl.FRAMEBUFFER, out8FB);
    gl.viewport(0, 0, 8, 8);
    gl.useProgram(mipProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(mipProg.u('uTex'), 0);
    gl.uniform2f(mipProg.u('uCenter'), center[0], center[1]);
    gl.uniform2f(mipProg.u('uSpan'), span[0], span[1]);
    gl.uniform1i(mipProg.u('uMode'), mode);
    gl.uniform1f(mipProg.u('uLod'), lod || 0);
    fullscreen();
    const px = new Uint8Array(8 * 8 * 4);
    gl.readPixels(0, 0, 8, 8, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return px;
  }
  function expectFor(def, v){
    return [
      v, def.channels > 1 ? v : 0,
      def.channels > 3 ? v : 0,
      def.channels > 3 ? v : 1,
    ];
  }
  function rampExpected(def, fx, fy){
    return [
      fx, def.channels > 1 ? fy : 0,
      def.channels > 3 ? 1 - fx : 0,
      def.channels > 3 ? 0.25 : 1,
    ];
  }
  function near(got, exp, tol){
    for (let i = 0; i < 4; i++) if (!(Math.abs(got[i] - exp[i]) <= tol)) return false;
    return true;
  }

  /* Checking mip levels of a texture with a linear gradient (R=x, G=y, B=1-x, A=0.25): explicit sampling
     of the top level and implicit sampling through texture() under strong minification and with REPEAT at
     negative coordinates. An error, NaN or garbage in the mip levels gives wrong channels. */
  function testMipTexture(tex, def){
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    if (gl.getError() !== gl.NO_ERROR) return false;

    const expE = rampExpected(def, 0.5, 0.5);
    for (const lod of [1, 3, 5, 6, 8]){
      const pe = mipDraw(tex, 1, [-2.5, -1.5], [0, 0], lod);
      for (let i = 0; i < pe.length; i += 4){
        if (!near([pe[i] / 255, pe[i + 1] / 255, pe[i + 2] / 255, pe[i + 3] / 255], expE, 0.16)) return false;
      }
      if (gl.getError() !== gl.NO_ERROR) return false;
    }

    const span = [0.04, 0.5];
    const pi = mipDraw(tex, 0, [-2.5, -1.5], span, 0);
    for (let y = 0; y < 8; y++){
      for (let x = 0; x < 8; x++){
        const ux = -2.5 + ((x + 0.5) / 8 - 0.5) * span[0];
        const uy = -1.5 + ((y + 0.5) / 8 - 0.5) * span[1];
        const fx = ux - Math.floor(ux), fy = uy - Math.floor(uy);
        const exp = rampExpected(def, fx, fy);
        const o = (y * 8 + x) * 4;
        const exp2 = (def.channels > 3) ? exp : [exp[0], exp[1], 0, 1];
        const got = [pi[o] / 255, pi[o + 1] / 255, pi[o + 2] / 255, pi[o + 3] / 255];
        if (!near(got, exp2, 0.2)) return false;
      }
    }
    return gl.getError() === gl.NO_ERROR;
  }

  /* Strict anisotropy check: a sine with a period of 16 cells along y and different channel phases;
     under strong tilt (16 cells per pixel along y, fractions of a cell along x), both aniso=1 and aniso=8 must
     give mean 0.5 in each channel. Sampling corruption gives other values or NaN. */
  function testAnisoTexture(tex, def){
    if (!aniso) return false;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    if (gl.getError() !== gl.NO_ERROR) return false;
    const expA = rampExpected(def, 0.5, 0.5);
    for (const maxA of [1, 8]){
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, maxA);
      const p = mipDraw(tex, 0, [-2.5, -1.5], [0.02, 0.5], 0);
      for (let i = 0; i < p.length; i += 4){
        if (!near([p[i] / 255, p[i + 1] / 255, p[i + 2] / 255, p[i + 3] / 255], expA, 0.15)) return false;
      }
      if (gl.getError() !== gl.NO_ERROR) return false;
    }
    return true;
  }

  for (const key in GPU_FORMAT_DEFS){
    const def = GPU_FORMAT_DEFS[key];
    const cap = caps[key];
    clearErrors();

    /* 1. FBO completeness, writing a solid colour with different channels and reading it back. */
    const tex = makeTex(def, 4, 4);
    const fb = makeFB(tex);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE){
      cap.render = false; cap.linear = false; cap.mip = false;
      gl.deleteFramebuffer(fb); gl.deleteTexture(tex);
      clearErrors();
      continue;
    }
    writePattern(fb, 4, 4, 0, [0.25, 0.5, 0.75, 1.0]);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const got = sample(tex, [0.125, 0.125], 0, false);
    cap.render = near(got, [0.25, def.channels > 1 ? 0.5 : 0, def.channels > 3 ? 0.75 : 0, 1], 0.05)
              && gl.getError() === gl.NO_ERROR;
    if (!cap.render){
      cap.linear = false; cap.mip = false;
      gl.deleteFramebuffer(fb); gl.deleteTexture(tex);
      clearErrors();
      continue;
    }

    /* 2. Linear filtering: left half 0, right half 1, sampling exactly on the border — must be 0.5. */
    writePattern(fb, 4, 4, 1, null);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const lin = sample(tex, [0.5, 0.5], 0, false);
    cap.linear = near(lin, expectFor(def, 0.5), 0.12) && gl.getError() === gl.NO_ERROR;

    if (def.mips){
      /* 3. Mip levels on a real 256x256 texture: generation and explicit/implicit sampling. */
      const mtex = makeTex(def, 256, 256);
      const mfb = makeFB(mtex);
      renderRamp(mfb, 256, 256);
      const errR = gl.getError();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      cap.mip = cap.linear && errR === gl.NO_ERROR && testMipTexture(mtex, def);
      if (cap.mip && aniso){
        const atex = makeTex(def, 256, 256);
        const afb = makeFB(atex);
        writePattern(afb, 256, 256, 4, null);
        const errA = gl.getError();
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        cap.aniso = errA === gl.NO_ERROR && testAnisoTexture(atex, def);
        gl.deleteFramebuffer(afb);
        gl.deleteTexture(atex);
      }
      gl.deleteFramebuffer(mfb);
      gl.deleteTexture(mtex);
    } else {
      /* 3. Formats without mip levels (RGBA8, R8): linear sampling on 256x256 with REPEAT. */
      const btex = makeTex(def, 256, 256);
      const bfb = makeFB(btex);
      renderRamp(bfb, 256, 256);
      const errR = gl.getError();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, btex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      const s = sample(btex, [-2.5, -1.5], 0, false);
      cap.linear = cap.linear && errR === gl.NO_ERROR && gl.getError() === gl.NO_ERROR &&
                   near(s, rampExpected(def, 0.5, 0.5), 0.15);
      gl.deleteFramebuffer(bfb);
      gl.deleteTexture(btex);
    }
    gl.deleteFramebuffer(fb);
    gl.deleteTexture(tex);
    clearErrors();
  }

  /* MRT as in the demo: 4 targets (RGBA32F and RGBA16F mixed, as for displacement and slopes), then mip levels
     of those same textures. And a separate pair R16F + R8, as for foam and the spray field. */
  function testMRT(keys){
    const defs = keys.map(k => GPU_FORMAT_DEFS[k]);
    const texs = keys.map(k => makeTex(GPU_FORMAT_DEFS[k], 256, 256));
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    texs.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
    gl.drawBuffers(texs.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    const okFB = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    if (okFB){
      gl.viewport(0, 0, 256, 256);
      gl.useProgram(mrtProg);
      gl.uniform2f(mrtProg.u('uSize'), 256, 256);
      gl.uniform1i(mrtProg.u('uMode'), 0);
      fullscreen();
      const errDraw = gl.getError();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (errDraw === gl.NO_ERROR){
        texs.forEach((t, i) => {
          if (defs[i].mips && !testMipTexture(t, defs[i])) caps[keys[i]].mip = false;
        });
      }
      if (aniso){
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.viewport(0, 0, 256, 256);
        gl.useProgram(mrtProg);
        gl.uniform2f(mrtProg.u('uSize'), 256, 256);
        gl.uniform1i(mrtProg.u('uMode'), 1);
        fullscreen();
        const errA = gl.getError();
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        if (errA === gl.NO_ERROR){
          texs.forEach((t, i) => {
            if (defs[i].mips && !testAnisoTexture(t, defs[i])) caps[keys[i]].aniso = false;
          });
        }
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
    texs.forEach(t => gl.deleteTexture(t));
    clearErrors();
  }
  testMRT(['rgba32f', 'rgba16f', 'rgba32f', 'rgba16f']);
  testMRT(['r16f', 'r8']);
  testMRT(['rg16f', 'r8']);

  /* Hash and arithmetic: the integer hash must match JS, exp/sqrt — the expected numbers. */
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
  gl.deleteProgram(mipProg);
  gl.deleteProgram(mrtProg);
  gl.deleteFramebuffer(outFB); gl.deleteTexture(outTex);
  gl.deleteFramebuffer(out8FB); gl.deleteTexture(out8Tex);

  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, Math.max(1, gl.drawingBufferWidth), Math.max(1, gl.drawingBufferHeight));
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

/* Pick the first format from the list that passed the check: with mip levels and linear
   filtering, then linear only, then at least renderable. */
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

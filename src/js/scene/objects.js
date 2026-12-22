/* Solid objects of a host in the water: which of them are worth drawing. The host draws them (js/three/adapter.js), the shaders lay them into the frame:
   objects.frag — what is seen directly, objUnder in water.frag — what is seen through the surface from above. Only whole objects are judged here, a few per frame;
   where on the water to look for them is decided at the vertices of its mesh (scene/water.vert). */

/* The lowest height that can be seen through the water from above, m; −Infinity — the camera is in the water */
function objectsSight(F){
  if (F.under || F.nearSurf) return -Infinity;
  const { c, d } = clearest(F.env);
  return -(0.75 * ocean.hs + 0.3) - 3.9 / Math.min(...c.map((v, i) => v + d[i]));   /* 3.9 = ln 50: a fiftieth of the picture is left */
}

/* items — boxes of the objects, local coordinates, m: { lo: [x, y, z], hi: [x, y, z] }. Returns the plan of the frame:
     direct[i] — object i is drawn at the full size of the frame, for objects.frag; rect — the part of the screen they take, [x0, y0, x1, y1] from −1 to 1, or null
     below[i]  — object i is drawn into the half-size picture that the water shows; through — there is at least one such */
function objectsPlan(F, items){
  const { v, env } = F, { eye, VP, H, th } = v, wave = 0.75 * ocean.hs + 0.3, air = !F.under || F.nearSurf, wet = F.under || F.nearSurf;
  const { c: seeC, d: seeD } = clearest(env), lost = Math.min(...seeC.map((q, i) => q + seeD[i]));
  const kx = Math.hypot(1, th * v.asp), ky = Math.hypot(1, th), direct = [], below = [];
  let rect = null;
  for (const { lo, hi } of items){
    const X = 0.5 * (lo[0] + hi[0]) - eye[0], Y = 0.5 * (lo[1] + hi[1]) - eye[1], Z = 0.5 * (lo[2] + hi[2]) - eye[2];
    const size = Math.sqrt((hi[0] - lo[0]) ** 2 + (hi[1] - lo[1]) ** 2 + (hi[2] - lo[2]) ** 2);
    const flat = Math.hypot(Math.max(lo[0] - eye[0], eye[0] - hi[0], 0), Math.max(lo[2] - eye[2], eye[2] - hi[2], 0));   /* to the nearest side of the box */
    const near = Math.max(Math.hypot(flat, Math.max(lo[1] - eye[1], eye[1] - hi[1], 0)), 0.1);
    /* outside the cone of the frame, widened by the shift of the picture in the water; smaller than a pixel and a half; too far */
    const R0 = 0.5 * size + Math.max(-lo[1], 0) + wave, front = X * v.Fw[0] + Y * v.Fw[1] + Z * v.Fw[2];
    const side = Math.abs(X * v.Rt[0] + Y * v.Rt[1] + Z * v.Rt[2]), high = Math.abs(X * v.Ut[0] + Y * v.Ut[1] + Z * v.Ut[2]);
    if (size / near < 3 * th / H || front < -R0 || side > front * th * v.asp + R0 * kx || high > front * th + R0 * ky || (!air && near > F.range)){
      direct.push(false); below.push(false);
      continue;
    }
    /* directly: it may rise above a trough, or the camera is in the water */
    let on = false;
    if (hi[1] > -wave || (wet && near < F.range)){
      const r = [9, 9, -9, -9];
      for (let k = 0; k < 8; k++){
        const x = k & 1 ? hi[0] : lo[0], y = k & 2 ? hi[1] : lo[1], z = k & 4 ? hi[2] : lo[2], w = VP[3] * x + VP[7] * y + VP[11] * z + VP[15];
        if (w < 0.05){ r[0] = r[1] = -1; r[2] = r[3] = 1; break; }   /* a corner beside or behind the camera: the whole screen */
        const px = (VP[0] * x + VP[4] * y + VP[8] * z + VP[12]) / w, py = (VP[1] * x + VP[5] * y + VP[9] * z + VP[13]) / w;
        r[0] = Math.min(r[0], px); r[1] = Math.min(r[1], py); r[2] = Math.max(r[2], px); r[3] = Math.max(r[3], py);
      }
      const q = [Math.max(r[0], -1), Math.max(r[1], -1), Math.min(r[2], 1), Math.min(r[3], 1)];
      if (q[0] < q[2] && q[1] < q[3]){
        on = true;
        rect = rect ? [Math.min(rect[0], q[0]), Math.min(rect[1], q[1]), Math.max(rect[2], q[2]), Math.max(rect[3], q[3])] : q;
      }
    }
    direct.push(on);
    /* through the surface: the picture has to survive the water and the reflection, which hides everything at a low angle */
    let seen = false;
    if (air && lo[1] < wave){
      const up = Math.max(eye[1], 0.05), sinI = flat / Math.hypot(flat, up), sinT = 0.75 * sinI;
      const cosI = Math.min(Math.sqrt(1 - sinI * sinI) + 0.12, 1), way = Math.max(-hi[1] - wave, 0) / Math.sqrt(1 - sinT * sinT);   /* 0.12: slopes of the waves turned to the camera */
      seen = Math.exp(-lost * way) * 0.98 * (1 - Math.pow(1 - cosI, 5)) > 0.02;
    }
    below.push(seen);
  }
  return { direct, below, rect, through: below.includes(true) };
}

/* Passes and parts. o: { color, depth } — picture of the objects for objects.frag; { colorLow, depthLow } — the half-size one; packed — target of the half size
   with four 16-bit floats, for objectsPack, drawn before the frame; plan — of objectsPlan */
function objectsUni(F){ const p = F.v.projection; return { ...F.uni, uF: F.v.Fw, uR: F.camR, uU: F.camU, uCam: F.v.eye, uObjQ: [p[10], p[14]] }; }
function objectsPack(F, o){
  return { name: 'pack', prog: progObjPack, state: { depthMask: false }, uni: objectsUni(F),
    tex: { uObjC: o.colorLow, uObjD: o.depthLow, uShaft: F.shaftTex, uWaterline: wlTex } };
}
function objectsPart(F, o){   /* rect: the part of the frame it covers */
  return { name: 'objects', prog: progObjects, state: { depth: true }, uni: objectsUni(F), rect: o.plan.rect,
    tex: { uObjC: o.color, uObjD: o.depth, uShaft: F.shaftTex, uWaterline: wlTex, uCloudTex: cloudTex, uNrm1: ocean.nrm1, uNrm2: ocean.nrm2, uNrm3: ocean.nrm3 } };
}

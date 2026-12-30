/* The prints of what stands on the floor. A thing small on the screen is not drawn as geometry: its print lies on the ground, its picture from above with its height and with the shade it throws, and the shaders of the floor read it as they read
   the sand (groundPrint, printLift, common/lighting.glsl). So a reef without an end costs a fetch or two in a pixel, whatever stands there, and nothing of it comes or goes at once: the water takes it away little by little, as the floor.
   Three maps around the camera, PRINT_SIDE m, PRINT_N² texels each: the finest is read where it reaches. A map is a ring: a place of the world has its texel by the remainder of its coordinates, so nothing is moved when the camera goes on, and a
   block that comes in is drawn over the one that has gone out behind. The memory is always the same: RGBA8 of three layers and RG8 of three, 19 MB, only while there is something to print.
   Who gives the things: source — { version — grows when they have changed, shapes — [{ verts — x, y, z, colour (print pic) a vertex, tri, half — half the side of its picture, m, high — its height, m, round — its radius, m }], small — the extent of the smallest thing, m, tile — side
   of its tiles, m, places(i, j) — the things of a tile, [{ x, z, turn, scale, form — number of the shape }], null — not known yet: it is asked again in the next frame }. */
const PRINT_SIDE = [96, 192, 384, 1536, 6144], PRINT_N = 1024, PRINT_CELLS = 32, PRINT_PIC = 256, PRINT_HIGH = 8;   /* PRINT_CELLS — blocks along a map; PRINT_PIC — side of a picture, texels; PRINT_HIGH — the height that counts as 1, m */
const PRINT_DRAWS = 1200;   /* things drawn into the blocks in a frame, about: more would be a hitch */
const progPrintPic = program('print pic', PRINTPIC_VS, PRINTPIC_FS), progPrintShade = program('print shade', FS_VS, PRINTSHADE_FS), progPrint = program('print', PRINT_VS, PRINT_FS);
const prints = { source: null, given: null, colour: null, high: null, fbs: null, pics: null, key: '', half: PRINT_SIDE.map(() => 0), full: false, deep: 0,
                 at: PRINT_SIDE.map(() => new Int32Array(2 * PRINT_CELLS ** 2)), was: PRINT_SIDE.map(() => new Int32Array(PRINT_CELLS ** 2)), state: 0 };   /* at — which block of the world stands in a cell; was — by which state, 0 — none */
/* How deep a thing on the floor is noticed from the air (sightStand, js/scene/sight.js), a tenth more, and by so much more as the eye is under the water. Without a count of the sight there is no floor, and nothing to make */
function printsDeep(sight, depth){ prints.deep = sight ? 1.1 * sight.stand + depth : 0; }
/* Called by the host in every frame: null — nothing stands there */
function printsOf(source){ prints.given = source; }
function printsFree(){
  const p = prints;
  if (!p.colour) return;
  for (const fb of p.fbs.flat()) gpuDrop('Framebuffer', fb.fb);
  for (const t of [p.colour, p.high, ...p.pics]) gpuDrop('Texture', t);
  Object.assign(p, { source: null, colour: null, high: null, fbs: null, pics: null, key: '', half: PRINT_SIDE.map(() => 0), full: false });
  for (const w of p.was) w.fill(0);
}
/* The pictures of the shapes from above, once */
function printsNew(source){
  const p = prints, n = source.shapes.length, made = [];
  p.source = source;
  p.colour = gpuTexPlanes('rgba8', PRINT_N, PRINT_SIDE.length); p.high = gpuTexPlanes('rg8', PRINT_N, PRINT_SIDE.length);
  p.fbs = PRINT_SIDE.map((_, l) => l).map(l => [p.colour, p.high].map(t => gpuTarget([gpuLayer(t, l)], PRINT_N, PRINT_N)));
  p.pics = [gpuTexPlanes('rgba8', PRINT_PIC, n, true), gpuTexPlanes('rg8', PRINT_PIC, n, true)];
  const bare = gpuTexPlanes('rgba8', PRINT_PIC, n);   /* without the shade, only for now */
  source.shapes.forEach(({ verts, tri, half }, k) => {
    const t = gpuTargetDepth([bare, p.pics[1]].map(q => gpuLayer(q, k)), PRINT_PIC, PRINT_PIC), mesh = gpuMesh(verts, 4, tri, new Uint32Array(0));
    gpuClear(t, [0, 0, 0, 0], true);
    gpuPass({ prog: progPrintPic, target: t, state: { depth: true }, uni: { uPic: [1 / half, 1 / PRINT_HIGH] }, mesh });
    mesh.free(); made.push(t);
  });
  source.shapes.forEach(({ half }, k) => {
    const t = gpuTarget([gpuLayer(p.pics[0], k)], PRINT_PIC, PRINT_PIC);
    gpuPass({ prog: progPrintShade, target: t, tex: { uPicC: bare, uPicH: p.pics[1] }, uni: { uLayer: k, uSize: [2 * half, PRINT_HIGH] } });
    gpuFree({ fb: t.fb, tex: [] });
  });
  gpuDrop('Texture', bare);
  for (const t of made) gpuFree({ fb: t.fb, depth: t.depth, tex: [] });   /* the pictures stay */
  p.pics.forEach(gpuMips);
  p.pics = p.pics.map((t, i) => gpuPack(t, PRINT_PIC, i ? 'bc5' : 'bc7'));   /* they are seen through the waves only: the strong one */
}
/* For an eye in the water: how large a thing has to be on the screen, pixels across, to be drawn as geometry; smaller ones are their prints. Where more than PRINT_THINGS would be drawn, the bound goes up by little steps, and down again when there
   is room: a frame never costs more than so many things. n — how many there are now */
const PRINT_PX = 6, PRINT_THINGS = 260;
let printsCrowd = 1;
function printsLeast(){ return PRINT_PX * printsCrowd; }
function printsCount(n){ printsCrowd = n > PRINT_THINGS ? printsCrowd * 1.05 : Math.max(1, printsCrowd / 1.01); }
/* Up to this distance even the smallest thing is geometry, m */
function printsNear(v){ return prints.given ? prints.given.small / (printsLeast() * 2 * v.th / v.H) : 0; }
/* The things of the tiles that a square touches, x0…x1, z0…z1, with what reaches into it from outside; null — some tile is not known yet. All the tiles are asked for, so that the source learns of them at once */
function printsIn(source, x0, z0, x1, z1, reach){
  const T = source.tile, out = [];
  let known = true;
  for (let j = Math.round((z0 - reach) / T); j <= Math.round((z1 + reach) / T); j++) for (let i = Math.round((x0 - reach) / T); i <= Math.round((x1 + reach) / T); i++){
    const list = source.places(i, j);
    if (!list) known = false;
    else if (known) for (const q of list){
      const s = source.shapes[q.form], r = Math.min(reach, Math.max(1.42 * s.half, s.round + 2.5 * s.high) * q.scale);   /* so far goes its picture or its shade */
      if (q.x > x0 - r && q.x < x1 + r && q.z > z0 - r && q.z < z1 + r) out.push(q);
    }
  }
  return known ? out : null;
}
function printsDraw(l, i, j, list, to, beam){
  const p = prints, B = PRINT_SIDE[l] / PRINT_CELLS, S = PRINT_N / PRINT_CELLS, at = n => ((n % PRINT_CELLS) + PRINT_CELLS) % PRINT_CELLS * S, viewport = [at(i), at(j), S, S], cx = (i + 0.5) * B, cz = (j + 0.5) * B, k = 2 / B;
  const own = q => ({ uAt: [(q.x - cx) * k, (q.z - cz) * k, k], uTurn: [Math.cos(q.turn), Math.sin(q.turn), q.scale, p.source.shapes[q.form].half], uLayer: q.form });
  const [colour, high] = p.fbs[l];
  gpuClear(colour, [0, 0, 0, 1], false, viewport); gpuClear(high, [0, 0, 0, 1], false, viewport);
  if (!list.length) return;
  gpuPass({ prog: progPrint, target: colour, viewport, state: { blend: 'cover' }, tex: { uPic: p.pics[0] }, uni: { uSunTo: to, uTexel: PRINT_SIDE[l] / PRINT_N, uHigh: [0, 0, 0, 0] },
    draws: list.map(q => { const u = own(q); u.uAt.push(1.42 * q.scale * p.source.shapes[q.form].half); return { uni: u }; }) });
  gpuPass({ prog: progPrint, target: high, viewport, state: { blend: 'most' }, tex: { uPic: p.pics[1] }, uni: { uSunTo: to, uTexel: PRINT_SIDE[l] / PRINT_N },
    draws: list.map(q => { const u = own(q), s = p.source.shapes[q.form], h = s.high * q.scale, r = s.round * q.scale; u.uAt.push(Math.max(1.42 * q.scale * s.half, r + 2.5 * h)); u.uHigh = [h, r, beam, q.scale]; return { uni: u }; }) });
}
/* Before the floor is drawn: the blocks that are missing, the nearest first, then those drawn by an older state: they stay until their turn comes. near — up to what distance everything is drawn as geometry, m.
   Returns the textures and the uniforms of the shaders */
/* For an eye in the air what lies under the water is never drawn itself, only by its print: the surface tears and blurs it. The thing with the box lo … hi, local coordinates, — unless a trough may lay it bare */
function printOnly(F, { hi }){ return !F.under && !F.nearSurf && hi[1] <= -troughs(); }
function printsUpdate(env, eye, near){
  const p = prints, source = env.bottom ? p.given : null;
  if (p.source && p.source !== source) printsFree();
  if (!source) return { tex: { uPrintC: ftNone[0], uPrintH: ftNone[0] }, uni: { uPrint: GPU.v4a(new Array(4 * PRINT_SIDE.length).fill(0)), uPrintK: [0, 0] } };
  if (!p.source) printsNew(source);
  const x = eye[0] + world.ox, z = eye[2] + world.oz, to = env.sunTr.map(v => -v);
  const beam = Math.min(env.beam * env.sky.sunE[1] * Math.max(env.sun[1], 0) * env.scatK / Math.max(env.edUp[1], 1e-6), 1), key = [source.version, ...to.map(v => (20 * v).toFixed(0)), beam.toFixed(1)].join();
  if (key !== p.key){ p.key = key; p.state++; }
  let left = PRINT_DRAWS;
  p.full = true;
  PRINT_SIDE.forEach((side, l) => {
    const B = side / PRINT_CELLS, ci = Math.round(x / B), cj = Math.round(z / B), H = PRINT_CELLS / 2, at = p.at[l], was = p.was[l], miss = [];
    for (let j = cj - H; j < cj + H; j++) for (let i = ci - H; i < ci + H; i++){
      const s = (((j % PRINT_CELLS) + PRINT_CELLS) % PRINT_CELLS) * PRINT_CELLS + ((i % PRINT_CELLS) + PRINT_CELLS) % PRINT_CELLS, here = was[s] && at[2 * s] === i && at[2 * s + 1] === j;
      if (!here || was[s] !== p.state) miss.push([Math.max(Math.abs((i + 0.5) * B - x), Math.abs((j + 0.5) * B - z)) + (here ? side : 0), i, j, s, here]);
    }
    let half = 0.5 * side - B;   /* so far the map is right on all sides */
    if (miss.length){
      miss.sort((a, b) => a[0] - b[0]);
      for (const [d, i, j, s, here] of miss){
        const list = left > 0 ? printsIn(source, i * B, j * B, (i + 1) * B, (j + 1) * B, l < 4 ? 22 : 9) : null;
        if (list){ printsDraw(l, i, j, list, to, beam); at[2 * s] = i; at[2 * s + 1] = j; was[s] = p.state; left -= 2 * list.length + 8; }
        else if (!here){ half = Math.min(half, d - 0.5 * B); if (l < 4) p.full = false; }
      }
    }
    p.half[l] = Math.max(half, 0);
  });
  return { tex: { uPrintC: p.colour, uPrintH: p.high }, uni: { uPrint: GPU.v4a(PRINT_SIDE.flatMap((side, l) => [x, z, p.half[l], 1 / side])), uPrintK: [near, 1] } };
}

/* Where the flying spray may be seen. It is drawn no farther than SPRAY_REACH from the eye, and in light wind there is mostly none so near: then nobody looks for it along the rays. The cells of the sea that have any come from the card, 1–3 frames
   late (simulation/sprayseek.frag): a new plume is still thin then */
const SEEK_N = 32, SPRAY_REACH = 130;   /* cells along the tile; SPRAY_FAR of common/spray.glsl, change them together */
const progSpraySeek = program('sprayseek', FS_VS, SPRAYSEEK_FS);
const seekFB = gpuTarget([gpuTex('rgba32f', { filter: 'nearest', size: SEEK_N })], SEEK_N, SEEK_N), seekRead = gpuReadback(seekFB, SEEK_N, SEEK_N), seekGot = new Float32Array(4 * SEEK_N * SEEK_N);
let seekKnown = false;
/* After every step of the simulation with spray; plume — the field of the plumes */
const seekPoll = () => { if (seekRead.poll(seekGot)) seekKnown = true; };
function spraySeek(plume){
  seekPoll();
  if (seekRead.pending()) return;
  gpuPass({ prog: progSpraySeek, target: seekFB, tex: { uPlume: plume }, uni: { uSeekN: SEEK_N, uPlumeManual: plumeManualU, uPlumeEnc: plumeEncU } });
  seekRead.request();
}
function spraySeekForget(){ seekRead.free(); seekKnown = false; }
/* The part of the frame where spray may be seen, [x0, y0, x1, y1] from −1 to 1; null — nowhere. eye, VP — of the camera, local coordinates; wind — m/s: a plume flies on while the answer is on its way */
function sprayRect({ eye, VP }, wind){
  seekPoll();   /* on pause no step asks for it */
  if (!seekKnown) return [-1, -1, 1, 1];
  const side = L1 / SEEK_N, low = -0.6 * hs, high = 1.6 * hs + 4, more = 3 + 0.15 * wind, r = [1, 1, -1, -1];   /* the layer of sprayWay, common/spray.glsl */
  const dy = Math.max(low - eye[1], eye[1] - high, 0), at = v => ((v % SEEK_N) + SEEK_N) % SEEK_N;
  if (dy > SPRAY_REACH) return null;
  const i0 = Math.floor((eye[0] - SPRAY_REACH - more) / side), i1 = Math.floor((eye[0] + SPRAY_REACH + more) / side), j0 = Math.floor((eye[2] - SPRAY_REACH - more) / side), j1 = Math.floor((eye[2] + SPRAY_REACH + more) / side);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++){
    if (!(seekGot[4 * (at(j) * SEEK_N + at(i))] > 2e-4)) continue;
    const lo = [i * side - more, low, j * side - more], hi = [(i + 1) * side + more, high, (j + 1) * side + more];
    if (Math.hypot(Math.max(lo[0] - eye[0], eye[0] - hi[0], 0), dy, Math.max(lo[2] - eye[2], eye[2] - hi[2], 0)) > SPRAY_REACH || !boxInFrame(VP, { lo, hi })) continue;
    for (let k = 0; k < 8; k++){
      const x = k & 1 ? hi[0] : lo[0], y = k & 2 ? hi[1] : lo[1], z = k & 4 ? hi[2] : lo[2], w = VP[3] * x + VP[7] * y + VP[11] * z + VP[15];
      if (w < 0.05) return [-1, -1, 1, 1];   /* a corner beside or behind the camera */
      const a = (VP[0] * x + VP[4] * y + VP[8] * z + VP[12]) / w, b = (VP[1] * x + VP[5] * y + VP[9] * z + VP[13]) / w;
      r[0] = Math.min(r[0], a); r[1] = Math.min(r[1], b); r[2] = Math.max(r[2], a); r[3] = Math.max(r[3], b);
    }
  }
  const c = [Math.max(r[0], -1), Math.max(r[1], -1), Math.min(r[2], 1), Math.min(r[3], 1)];
  return c[0] < c[2] && c[1] < c[3] ? c : null;
}

/* Map of the nodes of the water mesh (scene/nodes.frag), a texel per vertex: places in 32 bits, or the surface near the camera jitters;
   the refracted rays in 16; for a host with objects (NODE_SLOPES, common/config.js) the normals too. As large as the mesh of this window may be with its largest margin: at 2880×1620 2.2 MB, without the normals 1.8.
   lampFB — marks of the lamps at the nodes (scene/lampmark.frag), only for a host with lamps; the linear filter gives four nodes at once (scene/waterplace.vert).
   nodeSize(most, rows) — before the pass of the nodes: another window has another mesh (radGrid, common/scene/radial.js) */
const nodeTex = [];
let nodeFB = null, lampFB = null, nodeRows = null;
function nodeSize(most, rows){
  const w = most + 1, h = rows + 1;
  if (nodeFB && nodeFB.w === w && nodeFB.h === h) return;
  if (nodeFB){ gpuFree(nodeFB); if (lampFB) gpuFree(lampFB); nodeRows.free(); }
  nodeTex.splice(0, nodeTex.length, ...['rgba32f', 'rgba32f', mipRGBAKey, ...(NODE_SLOPES ? [mipRGBAKey] : [])].map(k => gpuTex(k, { filter: 'nearest', size: [w, h], clamp: true })));
  nodeFB = gpuTarget(nodeTex, w, h);
  if (waterLit) lampFB = gpuTarget([gpuTex('r8', { size: [w, h], clamp: true })], w, h);
  nodeRows = rowsMesh(h);
}
/* Map of the water in the frame (scene/watermap.frag), counted before the nodes and only when somebody reads it (scenePrepare, webgl/scene/render.js): attenuation of the image in two layers, of the light, brightness. It follows the mesh, its
   cells are 1.4–2 times coarser: the finest patches of the water are 9 m. At 2880×1620 128 × 128, 0.5 MB. waterMapSize — after radGrid, when the window has another mesh */
const wmRead = {};
let wmFB = null, wmRows = null;
function waterMapSize({ most, rows }){
  const w = Math.round((most + 1) / 2), h = Math.round(rows * 0.71);
  if (wmFB){ gpuFree(wmFB); wmRows.free(); }
  wmFB = gpuTarget([0, 1, 2, 3].map(() => gpuTex(mipRGBAKey, { size: [w, h], clamp: true })), w, h);
  ['uWmU', 'uWmD', 'uWmK', 'uWmL'].forEach((n, i) => { wmRead[n] = wmFB.tex[i]; });
  wmRows = rowsMesh(h);
}
/* Rectangles over the rows of a target, a mesh for scene/fanrows.vert: place in the target, −1…1; the row, 0…1 */
function rowsMesh(n){
  const v = new Float32Array(n * 12), tri = new Uint32Array(n * 6);
  for (let j = 0; j < n; j++){
    const y0 = 2 * j / n - 1, y1 = 2 * (j + 1) / n - 1, r = j / (n - 1), o = 4 * j;
    v.set([-1, y0, r, 1, y0, r, -1, y1, r, 1, y1, r], 12 * j);
    tri.set([o, o + 1, o + 2, o + 2, o + 1, o + 3], 6 * j);
  }
  return gpuMesh(v, 3, tri, new Uint32Array(0));
}

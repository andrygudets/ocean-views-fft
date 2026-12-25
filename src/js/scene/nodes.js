/* Map of the nodes of the water mesh (scene/nodes.frag), a texel per vertex: places in 32 bits, or the surface near the camera jitters;
   the refracted rays in 16; for a host with objects (NODE_SLOPES, js/config.js) the normals too. 3.1 MB, without them 2.6 */
const NODES_W = RAD_MAX + 1, NODES_H = RAD_MAX + 1;
const nodeTex = ['rgba32f', 'rgba32f', mipRGBAKey, ...(NODE_SLOPES ? [mipRGBAKey] : [])].map(k => gpuTex(k, { filter: 'nearest', size: [NODES_W, NODES_H], clamp: true }));
const nodeFB = gpuTarget(nodeTex, NODES_W, NODES_H);
/* Marks of the lamps at the nodes (scene/lampmark.frag): 65 KB, only for a host with lamps. The linear filter gives four nodes at once (scene/waterplace.vert) */
const lampFB = waterLit ? gpuTarget([gpuTex('r8', { size: [NODES_W, NODES_H], clamp: true })], NODES_W, NODES_H) : null;
/* Map of the water in the frame (scene/watermap.frag), counted before the nodes and only when somebody reads it (scenePrepare, js/scene/render.js): attenuation of the image in two layers, of the light, brightness. Its cells are 1.5–3 times coarser than those of
   the mesh: the finest patches of the water are 9 m. 0.5 MB */
const WM_N = [128, 128];
const wmTex = [0, 1, 2, 3].map(() => gpuTex(mipRGBAKey, { size: WM_N, clamp: true })), wmFB = gpuTarget(wmTex, ...WM_N);
const wmRead = { uWmU: wmTex[0], uWmD: wmTex[1], uWmK: wmTex[2], uWmL: wmTex[3] };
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
const nodeRows = rowsMesh(RAD_ROWS + 1), wmRows = rowsMesh(WM_N[1]);

/* Map of the nodes of the water mesh (scene/nodes.frag), a texel per vertex, for the wider of the two meshes: places in 32 bits, or the surface near the camera jitters;
   the refracted rays in 16; for the reflections of objects (REFLECTED, js/config.js) the normals too. 2.2 MB, without them 1.9 */
const NODES_W = 2 * RAD_COLS + 1, NODES_H = RAD_ROWS + 1;
const nodeTex = ['rgba32f', 'rgba32f', mipRGBAKey, ...(REFLECTED ? [mipRGBAKey] : [])].map(k => gpuTex(k, { filter: 'nearest', size: [NODES_W, NODES_H], clamp: true }));
const nodeFB = gpuTarget(nodeTex, NODES_W, NODES_H);
/* Map of the water in the frame (scene/watermap.frag), counted before the nodes: attenuation of the image in two layers, of the light, brightness. Its cells are 1.5–3 times coarser than those of
   the mesh: the finest patches of the water are 9 m. 0.5 MB */
const WM_N = [128, 128];
const wmTex = [0, 1, 2, 3].map(() => gpuTex(mipRGBAKey, { size: WM_N, clamp: true })), wmFB = gpuTarget(wmTex, ...WM_N);
const wmRead = { uWmU: wmTex[0], uWmD: wmTex[1], uWmK: wmTex[2], uWmL: wmTex[3] };

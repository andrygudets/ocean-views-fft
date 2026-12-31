/* What is counted only while the water is in the frame: the ripples, the mesh of its surface. Whether it is there the card knows (waterSeen, webgpu/shaders/scene/camera.wgsl): every size asked for here it writes into seenCalls as it is, or as 0.
   What goes on by itself or is wanted elsewhere is not of this kind: the waves, the foam, the plumes */
const SEEN_MOST = 40, seenAsked = gpuBuffer('sizes, while the water is seen', 16 * SEEN_MOST, 'storage to'), seenCalls = gpuBuffer('calls, while the water is seen', 12 * SEEN_MOST, 'storage indirect');
let seenN = 0;
/* A size for gpuRun, [x, y, z] workgroups. Called once for each, not in every frame */
function onlySeen(size){
  if (seenN >= SEEN_MOST) fail('onlySeen: ' + L('too many sizes', 'слишком много размеров'));
  device.queue.writeBuffer(seenAsked.buffer, 16 * seenN, new Uint32Array([...size, 0]));
  return { buffer: seenCalls, at: 12 * seenN++ };
}

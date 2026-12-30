/* Where the lamps of the frame are: one on a body that the card moves takes its place from the pose, and the water at each is that of this very frame. In: the lists of js/webgpu/scene/objects.js (sea.lampP, lampC, lampQ); out: what every shader
   reads (common/lamps.wgsl) */
@group(0) @binding(AUTO) var<storage, read_write> lampsOut: LampsNow;
@group(0) @binding(AUTO) var<storage, read> poses: array<Pose>;
@compute @workgroup_size(1) fn main() {
  for (var k = 0; k < 3 * LAMPS_MAX; k++){
    if (k % LAMPS_MAX >= sea.lampN[k / LAMPS_MAX]) { continue; }
    var p = sea.lampP[k].xyz; let q = sea.lampQ[k];
    if (q.w > 0.5) { p = posePoint(poses[u32(q.w) - 1u], q.xyz); }
    lampsOut.P[k] = vec4f(p, sea.lampP[k].w); lampsOut.C[k] = vec4f(sea.lampC[k].rgb, waterHeightAt(p.xz, sea.windD) - p.y);
  }
}

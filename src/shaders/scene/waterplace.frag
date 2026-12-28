/* Two whole numbers of 16 bits. The first: the column of the cell in the lower 12 bits, above them its triangle: 1 — the second one, the farther, + 2 — the cell is cut along a–d (common/meshcell.glsl), + 4 — the light of a lamp may be
   seen in it (scene/lampmark.frag), + 8 — there is water. The second: the row */
in vec2 vIn;
flat in ivec3 vCell;
out highp uvec2 frag;
void main(){
  bool far = (vCell.z & 1) == 0 ? vIn.x + vIn.y > 1.0 : vIn.y > vIn.x;
  frag = uvec2(vCell.x | (8 + 2 * vCell.z + (far ? 1 : 0)) << 12, vCell.y);
}

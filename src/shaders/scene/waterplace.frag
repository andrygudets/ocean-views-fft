/* Column and row of the cell (below 256 both, js/config.js); its triangle: 1 — the second one, the farther, + 2 — the cell is cut along a–d (common/meshcell.glsl), + 4 — the light of a lamp may be seen in it (scene/lampmark.frag); alpha 0 — no water */
in vec2 vIn;
flat in ivec3 vCell;
out vec4 frag;
void main(){
  bool far = (vCell.z & 1) == 0 ? vIn.x + vIn.y > 1.0 : vIn.y > vIn.x;
  frag = vec4(vec2(vCell.xy), float((far ? 1 : 0) + 2 * vCell.z), 255.0) / 255.0;
}

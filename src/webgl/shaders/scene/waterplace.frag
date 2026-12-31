/* Two whole numbers of 16 bits. The first: the column of the cell in the lower 12 bits, above them its triangle: 1 — the second one, the farther, + 2 — the cell is cut along a–d (common/meshcell.glsl), + 4 — the light of a lamp may be
   seen in it (scene/lampmark.frag), + 8 — there is water. The second: the row, and in its highest bit — the cell may show an object of the host (scene/nodemarks.frag), in the next one — there is foam, bubbles or a breaking crest in it or about it */
/* 1 — the lens stands in the surface: the pixels whose rays start in the water are left to scene/waterbelow.frag; the chunk common/waterline.glsl then stands right here (webgl/scene/programs.js). Not a uniform: with a discard
   in its text the card cannot drop the hidden triangles early */
#define PLACE_NEAR 0
#if PLACE_NEAR
uniform vec2 uPxS;   /* 2 / size of the frame, pixels */
#endif
in vec2 vIn;
flat in ivec3 vCell;
out highp uvec2 frag;
void main(){
#if PLACE_NEAR
  if (pixelStartsUnder(uPxS)) discard;
#endif
  bool far = (vCell.z & 1) == 0 ? vIn.x + vIn.y > 1.0 : vIn.y > vIn.x;
  frag = uvec2(vCell.x | (8 + 2 * (vCell.z & 3) + (far ? 1 : 0)) << 12, vCell.y | (vCell.z >> 2 & 1) << 15 | (vCell.z >> 3) << 14);
}
